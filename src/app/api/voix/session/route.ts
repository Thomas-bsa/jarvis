import { after } from "next/server";
import { owned } from "@/server/auth";
import { syncHealthLater } from "@/server/google/health";
import { createPass, openTicket, rememberAttempts } from "@/server/live";
import { context, persona } from "@/server/persona";
import { getProfile } from "@/server/profile";
import { digestPending, saveTalk, worthKeeping, type Heard } from "@/server/talks";

export const maxDuration = 60;

interface Wish {
  /** Only a new pass, for a conversation that lasts. */
  renouveler?: boolean;
  /** The conversation that has just ended. It comes along so that Delta always knows of it. */
  precedente?: Heard | null;
  /** The conversation going on, when only the line changes. */
  sauf?: string | null;
  /** An older conversation to take up again. */
  reprise?: string | null;
  /** The device lets no other voice through than the owner's. */
  seul?: boolean;
}

/** Everything the device needs to talk with Delta live. */
export const POST = owned(async (request) => {
  const { renouveler, precedente, sauf, reprise, seul } = (await request.json().catch(() => ({}))) as Wish;
  if (renouveler) return Response.json(await createPass());
  const profile = await getProfile();
  let kept = false;
  if (precedente && worthKeeping(profile)) {
    try {
      await saveTalk(precedente);
      kept = true;
    } catch (e) {
      console.error("memory", e);
    }
  }
  const system = `${persona(profile, "voix", seul === true)}\n\n${await context(profile, { talk: sauf, resume: reprise })}`;
  const ticket = await openTicket({ system, profile });
  syncHealthLater(profile, 20);
  after(() => digestPending(2).catch((e) => console.error("digest", e)));
  return Response.json({ ...ticket, kept });
});

/** The device reports which way worked. */
export const PATCH = owned(async (request) => {
  const { ok, echecs } = (await request.json()) as { ok?: string | null; echecs?: { label: string; reason: string }[] };
  await rememberAttempts(ok ?? null, (echecs ?? []).slice(0, 12).map((e) => ({ label: String(e.label).slice(0, 80), reason: String(e.reason).slice(0, 200) })));
  return Response.json({ ok: true });
});

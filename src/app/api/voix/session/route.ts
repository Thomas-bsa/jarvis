import { owned } from "@/server/auth";
import { createPass, openTicket, rememberAttempts } from "@/server/live";
import { context, persona } from "@/server/persona";
import { getProfile } from "@/server/profile";

export const maxDuration = 30;

/** Everything the device needs to talk with Delta live. */
export const POST = owned(async (request) => {
  const { renouveler } = (await request.json().catch(() => ({}))) as { renouveler?: boolean };
  if (renouveler) return Response.json(await createPass());
  const profile = await getProfile();
  const system = `${persona(profile, "voix")}\n\n${await context(profile)}`;
  return Response.json(await openTicket({ system, profile }));
});

/** The device reports which way worked. */
export const PATCH = owned(async (request) => {
  const { ok, echecs } = (await request.json()) as { ok?: string | null; echecs?: { label: string; reason: string }[] };
  await rememberAttempts(ok ?? null, (echecs ?? []).slice(0, 12).map((e) => ({ label: String(e.label).slice(0, 80), reason: String(e.reason).slice(0, 200) })));
  return Response.json({ ok: true });
});

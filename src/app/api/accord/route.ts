import { after } from "next/server";
import { owned } from "@/server/auth";
import { correct, letGo } from "@/server/held";
import { planNext } from "@/server/horloge";
import { getProfile } from "@/server/profile";
import { runTool } from "@/server/tools";

export const maxDuration = 60;

/** The owner answers on the screen: what was waiting is done, or forgotten. Without an answer, it is only corrected. */
export const POST = owned(async (request) => {
  const { id, oui, change } = (await request.json()) as { id?: string; oui?: boolean; change?: Record<string, unknown> };
  if (oui === undefined) {
    const kept = await correct(String(id ?? ""), change ?? {});
    return Response.json({ ok: kept, message: kept ? "Corrigé." : "Cette demande a expiré." });
  }
  const held = await letGo(String(id ?? ""));
  if (!oui) return Response.json({ ok: true, message: "C'est abandonné." });
  if (!held) return Response.json({ ok: false, message: "Cette demande a expiré. Redis-le à Delta." });
  const result = await runTool(held.tool, { ...held.args, ...change }, { profile: await getProfile(), image: null, place: held.place, sure: true });
  if (result.changed) after(() => planNext());
  return Response.json(result);
});

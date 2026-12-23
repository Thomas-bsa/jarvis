import { after } from "next/server";
import { owned } from "@/server/auth";
import { planNext } from "@/server/horloge";
import { getProfile } from "@/server/profile";
import { runTool } from "@/server/tools";

// Long enough for a real reflection.
export const maxDuration = 120;

/** Delta uses one of its tools during a live conversation. */
export const POST = owned(async (request) => {
  const { nom, args, image } = (await request.json()) as { nom?: string; args?: Record<string, unknown>; image?: string | null };
  const result = await runTool(String(nom ?? ""), args ?? {}, { profile: await getProfile(), image: image || null });
  if (result.changed) after(() => planNext());
  return Response.json(result);
});

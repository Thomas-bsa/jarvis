import { after } from "next/server";
import type { Line } from "@/core/types";
import { owned } from "@/server/auth";
import { getProfile } from "@/server/profile";
import { digest, digestPending, saveTalk, worthKeeping } from "@/server/talks";

export const maxDuration = 60;

/** Saves the conversation as it goes; at the end, Delta sums it up in the background. */
export const POST = owned(async (request) => {
  const { id, debut, lignes, fin } = (await request.json()) as { id?: string; debut?: string; lignes?: Line[]; fin?: boolean };
  const start = new Date(String(debut));
  if (!id || !/^[\w-]{8,40}$/.test(id)) return Response.json({ error: "Conversation inconnue." }, { status: 400 });
  if (!worthKeeping(await getProfile())) return Response.json({ ok: true });
  if (Array.isArray(lignes) && !Number.isNaN(start.getTime())) await saveTalk(id, start.toISOString(), lignes);
  if (fin) {
    after(async () => {
      await digest(id)
        .then(() => digestPending(1))
        .catch((e) => console.error("digest", e));
    });
  }
  return Response.json({ ok: true });
});

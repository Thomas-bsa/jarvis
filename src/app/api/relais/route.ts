import { after } from "next/server";
import type { DeviceState, Line } from "@/core/types";
import { owned } from "@/server/auth";
import { GeminiError, transcribe } from "@/server/gemini";
import { planNext } from "@/server/horloge";
import { getProfile } from "@/server/profile";
import { converse } from "@/server/relay";

export const maxDuration = 300;

/** One exchange without the live line: a recording or a written message, and Delta's answer. */
export const POST = owned(async (request) => {
  const { lignes, audio, image, conversation, appareil } = (await request.json()) as {
    lignes?: Line[];
    audio?: string;
    image?: string | null;
    conversation?: string;
    appareil?: DeviceState;
  };
  const lines = (lignes ?? []).slice(-24);
  try {
    let heard: string | null = null;
    if (audio) {
      heard = await transcribe(audio);
      if (!heard) return Response.json({ entendu: "", texte: "", panels: [], effects: [] });
      lines.push({ who: "moi", text: heard });
    }
    const reply = await converse({ profile: await getProfile(), lines, image, place: "ecrit", talk: conversation ?? null, device: appareil ?? null });
    if (reply.changed) after(() => planNext());
    return Response.json({ entendu: heard, texte: reply.text, panels: reply.panels, effects: reply.effects, changed: reply.changed, par: reply.by });
  } catch (e) {
    if (e instanceof GeminiError) return Response.json({ error: e.message, trouble: e.trouble }, { status: 502 });
    throw e;
  }
});

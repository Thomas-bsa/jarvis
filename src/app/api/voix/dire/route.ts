import type { Voice } from "@/core/types";
import { VOICES } from "@/core/voices";
import { speakable } from "@/core/text";
import { owned } from "@/server/auth";
import { GeminiError } from "@/server/gemini";
import { getProfile } from "@/server/profile";
import { frenchVoices, speak } from "@/server/speech";

export const maxDuration = 60;

/** A text said aloud, by Delta's voice or by one being tried out. */
export const POST = owned(async (request) => {
  const { texte, voix } = (await request.json()) as { texte?: string; voix?: string };
  const text = speakable(String(texte ?? "")).slice(0, 2000);
  if (!text) return Response.json({ error: "Il n'y a rien à dire." }, { status: 400 });
  let voice: Voice = (await getProfile()).voice;
  if (voix && voix !== voice.id) voice = VOICES.find((v) => v.id === voix) ?? (await frenchVoices()).find((v) => v.id === voix) ?? voice;
  try {
    const wav = await speak(text, voice);
    return new Response(new Uint8Array(wav), { headers: { "Content-Type": "audio/wav", "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    if (e instanceof GeminiError) return Response.json({ error: e.message, trouble: e.trouble }, { status: e.trouble === "quota" ? 429 : 502 });
    throw e;
  }
});

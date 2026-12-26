import "server-only";
import { Mp3Encoder } from "@breezystack/lamejs";
import type { Voice } from "@/core/types";
import { DEFAULT_VOICE, VOICES, isClassic } from "@/core/voices";
import { cached } from "./db";
import { GeminiError, gemini, trouble } from "./gemini";

// Delta's voice outside live conversations: samples, briefings read aloud, relay mode.

const SPEAKERS = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview"];

interface Spoken {
  candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[];
}

/** A text said by a human voice, as a WAV file. */
export async function speak(text: string, voice: Voice): Promise<Buffer> {
  let last: GeminiError = trouble("panne");
  for (const model of SPEAKERS) {
    // The larger catalogue is recent: older models fall back to a studio voice.
    for (const name of isClassic(voice.id) ? [voice.id] : [voice.id, closestClassic(voice).id]) {
      try {
        const reply = await gemini<Spoken>(`models/${model}:generateContent`, {
          timeout: 25000,
          body: {
            contents: [{ role: "user", parts: [{ text }] }],
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: { languageCode: "fr-FR", voiceConfig: { prebuiltVoiceConfig: { voiceName: name } } },
            },
          },
        });
        const audio = reply.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
        if (audio?.data) return toWav(Buffer.from(audio.data, "base64"), audio.mimeType ?? "");
        last = trouble("panne", "voix vide");
      } catch (e) {
        if (!(e instanceof GeminiError)) throw e;
        if (e.trouble === "cle") throw e;
        last = e;
        if (e.trouble !== "refus") break;
      }
    }
  }
  throw last;
}

function toWav(audio: Buffer, mime: string): Buffer {
  if (audio.subarray(0, 4).toString("latin1") === "RIFF") return audio;
  const rate = Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + audio.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(audio.length, 40);
  return Buffer.concat([head, audio]);
}

/** Lighter, for a messenger. */
export function toMp3(wav: Buffer): { data: Buffer; seconds: number } {
  const rate = wav.readUInt32LE(24);
  const channels = wav.readUInt16LE(22);
  let at = 12;
  while (at + 8 <= wav.length && wav.toString("latin1", at, at + 4) !== "data") at += 8 + wav.readUInt32LE(at + 4) + (wav.readUInt32LE(at + 4) % 2);
  const sound = wav.subarray(at + 8);
  const samples = new Int16Array(Math.floor(sound.length / 2 / channels));
  for (let i = 0; i < samples.length; i++) samples[i] = sound.readInt16LE(i * 2 * channels);
  const encoder = new Mp3Encoder(1, rate, 64);
  const out: Buffer[] = [];
  // The encoder lends its own memory, as signed numbers: copy what it gives.
  const keep = (x: Uint8Array) => out.push(Buffer.from(new Uint8Array(x.buffer, x.byteOffset, x.byteLength)));
  for (let i = 0; i < samples.length; i += 1152) keep(encoder.encodeBuffer(samples.subarray(i, i + 1152)));
  keep(encoder.flush());
  return { data: Buffer.concat(out), seconds: Math.max(1, Math.round(samples.length / rate)) };
}

export const closestClassic = (v: Voice): Voice =>
  VOICES.find((x) => x.id === v.id) ?? VOICES.find((x) => x.gender === v.gender) ?? DEFAULT_VOICE;

// ---------- Catalogue ----------

interface RemoteVoice {
  id?: string;
  display_name?: string;
  gender?: string;
  pitch?: string;
}
interface VoicePage {
  voices?: RemoteVoice[];
  next_page_token?: string;
}

const PITCH: Record<string, string> = { low: "grave", medium: "médium", high: "aiguë" };

/** Gemini's own French voices, or an empty list when the catalogue is closed. */
export async function frenchVoices(): Promise<Voice[]> {
  return cached("voix-fr", 7 * 24 * 3600, async () => {
    const out: Voice[] = [];
    let page = "";
    for (let i = 0; i < 4; i++) {
      const r = await gemini<VoicePage>(
        `voices?type=prebuilt&language_code=fr-FR&page_size=1000${page ? `&page_token=${encodeURIComponent(page)}` : ""}`,
        { timeout: 12000 }
      );
      for (const v of r.voices ?? []) {
        const gender = /^f/i.test(v.gender ?? "") ? "f" : /^m/i.test(v.gender ?? "") ? "m" : null;
        if (!v.id || !gender || isClassic(v.id)) continue;
        out.push({ id: v.id, label: v.display_name || v.id, gender, style: PITCH[(v.pitch ?? "").toLowerCase()] ?? "française" });
      }
      page = r.next_page_token ?? "";
      if (!page) break;
    }
    return out;
  }).catch(() => []);
}

import "server-only";
import type { LiveAttempt, LiveTicket, Profile } from "@/core/types";
import { isClassic } from "@/core/voices";
import { cached, db } from "./db";
import { GEMINI, gemini } from "./gemini";
import { closestClassic } from "./speech";
import { ASIDE, liveTools } from "./tools";

// Opens the way for a live voice conversation between the device and Gemini.
// The device never sees the real key: it gets a short-lived pass, and an ordered list
// of ways to connect. If the first one is refused (quota, model gone, option not
// allowed), it simply tries the next.

// Best first. "duplex" cannot take written turns, and the others are not assistants.
const KNOWN = ["gemini-live-1", "gemini-4-live", "gemini-3.8-live", "gemini-3.1-flash-live-preview", "gemini-2.5-flash-native-audio-preview-12-2025"];
const NOT_FOR_US = /translate|transcribe|tts|image|music|robotics|duplex|avatar|thinking|embedding/;

interface ModelPage {
  models?: { name: string; supportedGenerationMethods?: string[] }[];
}

async function voiceModels(): Promise<string[]> {
  const found = await cached("modeles-voix", 12 * 3600, async () => {
    const r = await gemini<ModelPage>("models?pageSize=1000", { timeout: 6000 });
    return (r.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes("bidiGenerateContent"))
      .map((m) => m.name.replace(/^models\//, ""))
      .filter((name) => !NOT_FOR_US.test(name));
  }).catch(() => [] as string[]);
  if (!found.length) return KNOWN.slice(0, 4);
  return found.sort((a, b) => rank(b) - rank(a)).slice(0, 4);
}

/** "gemini-live-2" over "gemini-live-1" over "gemini-4-live" over the older previews. */
function rank(name: string): number {
  const live = /^gemini-live-(\d+(?:\.\d+)?)/.exec(name);
  const dated = /^gemini-(\d+(?:\.\d+)?)/.exec(name);
  let score = live ? 1000 + Number(live[1]) * 10 : Number(dated?.[1] ?? 0) * 10;
  if (/native-audio/.test(name)) score -= 100;
  if (/preview|exp/.test(name)) score -= 5;
  return score;
}

/** Models of the 2.5 and 3.1 generations know neither spoken languages nor slow tools. */
const modern = (name: string) => /^gemini-live-/.test(name) || Number(/^gemini-(\d+(?:\.\d+)?)/.exec(name)?.[1] ?? 0) >= 3.5;

interface Session {
  system: string;
  profile: Profile;
}

function attempt(model: string, { system, profile }: Session, extras: { search: boolean; full: boolean }): LiveAttempt {
  const async = modern(model);
  const voice = async && extras.full ? profile.voice : closestClassic(profile.voice);
  const tools: object[] = [{ functionDeclarations: liveTools(async) }];
  if (extras.search) tools.push({ googleSearch: {} });
  return {
    label: `${model}${extras.search ? "+web" : ""}${extras.full ? "" : "-simple"}`,
    model,
    async,
    setup: {
      model: `models/${model}`,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          // Without a language, voices speak French with an American accent.
          ...(async && extras.full ? { languageCode: "fr-FR" } : {}),
          voiceConfig: { prebuiltVoiceConfig: { voiceName: voice.id } },
        },
        ...(extras.full ? { mediaResolution: "MEDIA_RESOLUTION_MEDIUM" } : {}),
      },
      systemInstruction: { parts: [{ text: system }] },
      tools,
      inputAudioTranscription: async && extras.full ? { languageCodes: ["fr-FR"], customVocabulary: ["Delta"] } : {},
      outputAudioTranscription: {},
      // Old parts of a long talk fade out: no time limit, and the free quota lasts.
      contextWindowCompression: { triggerTokens: "26000", slidingWindow: { targetTokens: "12000" } },
      sessionResumption: {},
    },
  };
}

type Failures = Record<string, { at: number; times: number }>;
const MINUTE = 60 * 1000;
/** A way that failed rests 10 minutes, then 40, then almost three hours: quotas count by the minute and by the day. */
const resting = (f?: Failures[string]) => Boolean(f && Date.now() - f.at < 10 * MINUTE * 4 ** Math.min(2, f.times - 1));

export async function openTicket(session: Session): Promise<LiveTicket> {
  const [models, history, pass] = await Promise.all([voiceModels(), db.get("state", "voix").catch(() => null), createPass()]);
  const attempts: LiveAttempt[] = [];
  models.forEach((model, i) => {
    if (modern(model) && i < 2) attempts.push(attempt(model, session, { search: true, full: true }));
    attempts.push(attempt(model, session, { search: false, full: true }));
    if (i === 0) attempts.push(attempt(model, session, { search: false, full: false }));
  });
  if (!isClassic(session.profile.voice.id) && models[0]) {
    attempts.push(attempt(models[0], { ...session, profile: { ...session.profile, voice: closestClassic(session.profile.voice) } }, { search: false, full: true }));
  }
  // What failed recently goes last, so that a tired model costs nothing at the next start.
  const failed = (history?.failed ?? {}) as Failures;
  const since = (a: LiveAttempt) => (resting(failed[a.label]) ? failed[a.label].at : 0);
  attempts.sort((a, b) => since(a) - since(b));
  // Nothing answered a moment ago: one try is enough before the relay, a different one each time.
  const hopeless = attempts.every(since) && Date.now() - Number(history?.down ?? 0) < 20 * MINUTE;
  return { ...pass, attempts: hopeless ? attempts.slice(0, 1) : attempts, aside: ASIDE };
}

const HOUR = 60 * MINUTE;

export async function createPass(): Promise<{ url: string; expires: number }> {
  const expires = Date.now() + HOUR;
  const until = new Date(expires).toISOString();
  const pass = await gemini<{ name: string }>("auth_tokens", {
    timeout: 12000,
    body: { uses: 0, expireTime: until, newSessionExpireTime: until },
  });
  const url = `${GEMINI.replace(/^http/, "ws")}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(pass.name)}`;
  return { url, expires };
}

/** The device tells which way worked, and which did not. */
export async function rememberAttempts(ok: string | null, failed: { label: string; reason: string }[]): Promise<void> {
  const state = await db.get("state", "voix").catch(() => null);
  const known: Failures = { ...((state?.failed ?? {}) as Failures) };
  for (const f of failed) known[f.label] = { at: Date.now(), times: (known[f.label]?.times ?? 0) + 1 };
  if (ok) delete known[ok];
  for (const [label, f] of Object.entries(known)) if (Date.now() - f.at > 12 * HOUR) delete known[label];
  await db.put("state", "voix", {
    ok: ok ?? state?.ok ?? null,
    down: ok ? 0 : Date.now(),
    failed: known,
    last: failed.map((f) => `${f.label} : ${f.reason}`).slice(0, 6),
  });
}

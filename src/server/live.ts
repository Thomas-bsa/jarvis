import "server-only";
import { chooseModels, modern } from "@/core/lines";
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

interface ModelPage {
  models?: { name: string; supportedGenerationMethods?: string[] }[];
}

async function voiceModels(): Promise<string[]> {
  const found = await cached("modeles-direct", 12 * 3600, async () => {
    const r = await gemini<ModelPage>("models?pageSize=1000", { timeout: 6000 });
    return (r.models ?? []).filter((m) => m.supportedGenerationMethods?.includes("bidiGenerateContent")).map((m) => m.name.replace(/^models\//, ""));
  }).catch(() => [] as string[]);
  return chooseModels(found);
}

interface Session {
  system: string;
  profile: Profile;
}

interface Extras {
  /** Google search, which has its own quota. */
  search?: boolean;
  /** Everything recent models can do. Without it: only what every model has always accepted. */
  full?: boolean;
  /** One of the thirty voices that every model knows. */
  classic?: boolean;
}

function attempt(model: string, { system, profile }: Session, { search = false, full = false, classic = !full }: Extras): LiveAttempt {
  const voice = classic ? closestClassic(profile.voice) : profile.voice;
  const tools: object[] = [{ functionDeclarations: liveTools(full) }];
  if (search) tools.push({ googleSearch: {} });
  return {
    label: `${model}${search ? "+web" : ""}${full ? (classic ? "-classique" : "") : "-simple"}`,
    model,
    async: full,
    setup: {
      model: `models/${model}`,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          // Without a language, voices speak French with an American accent.
          ...(full ? { languageCode: "fr-FR" } : {}),
          voiceConfig: { prebuiltVoiceConfig: { voiceName: voice.id } },
        },
        ...(full ? { mediaResolution: "MEDIA_RESOLUTION_MEDIUM" } : {}),
      },
      systemInstruction: { parts: [{ text: system }] },
      tools,
      inputAudioTranscription: full ? { languageCodes: ["fr-FR"], customVocabulary: ["Delta"] } : {},
      outputAudioTranscription: {},
      // Old parts of a long talk fade out: no time limit, and the free quota lasts. What fades
      // here is written down as it goes, and found again with memoire_chercher.
      contextWindowCompression: full ? { triggerTokens: "42000", slidingWindow: { targetTokens: "22000" } } : { slidingWindow: {} },
      sessionResumption: {},
    },
  };
}

/** Every way to talk with this model, best first. */
function waysWith(model: string, place: number, profile: Profile): Extras[] {
  const ways: Extras[] = [];
  if (modern(model)) {
    if (place < 2) ways.push({ full: true, search: true });
    ways.push({ full: true });
    // A voice from the larger catalogue may be unknown to this model.
    if (place === 0 && !isClassic(profile.voice.id)) ways.push({ full: true, classic: true });
  }
  return [...ways, {}];
}

type Failures = Record<string, { at: number; times: number }>;
const MINUTE = 60 * 1000;
/** A way that failed rests 10 minutes, then 40, then almost three hours: quotas count by the minute and by the day. */
const resting = (f?: Failures[string]) => Boolean(f && Date.now() - f.at < 10 * MINUTE * 4 ** Math.min(2, f.times - 1));

export async function openTicket(session: Session): Promise<LiveTicket> {
  const [models, history, pass] = await Promise.all([voiceModels(), db.get("state", "voix").catch(() => null), createPass()]);
  const attempts = models.flatMap((model, i) => waysWith(model, i, session.profile).map((extras) => attempt(model, session, extras)));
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

import "server-only";
import { jsonIn, orderJson, type Call, type Content, type Part } from "@/core/brains";
import { SPARES, askDeep, listen, stepIn } from "./spares";

// Everything Delta asks of Google's Gemini over plain HTTP: thinking, reading images,
// listening to recordings, speaking a text. The live conversation is in live.ts. When Gemini
// has nothing left to give, Google's open models answer, then the services of spares.ts.

export type { Content, Part };

export const GEMINI = (process.env.DELTA_GEMINI_URL ?? "https://generativelanguage.googleapis.com").replace(/\/$/, "");

export function geminiKey(): string | null {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || null;
}

export type Trouble = "cle" | "quota" | "panne" | "refus";

export class GeminiError extends Error {
  trouble: Trouble;
  /** Google's own words, for the self-test. */
  detail: string;
  constructor(trouble: Trouble, message: string, detail = "") {
    super(message);
    this.name = "GeminiError";
    this.trouble = trouble;
    this.detail = detail;
  }
}

const WORDS: Record<Trouble, string> = {
  cle: "La clé Gemini est absente ou refusée. Vérifie GEMINI_API_KEY dans les réglages de Vercel.",
  quota: "Le quota gratuit de Gemini est épuisé pour le moment. Il se recharge chaque jour vers 9 h.",
  panne: "Gemini ne répond pas pour le moment.",
  refus: "Gemini a refusé cette demande.",
};
export const trouble = (kind: Trouble, detail = "") => new GeminiError(kind, WORDS[kind], detail);

/** One HTTP call. Problems come back as a GeminiError that says what to do. */
export async function gemini<T>(path: string, init: { body?: object; timeout?: number; method?: string } = {}): Promise<T> {
  const key = geminiKey();
  if (!key) throw trouble("cle");
  let res: Response;
  try {
    res = await fetch(`${GEMINI}/v1beta/${path}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: { "x-goog-api-key": key, ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(init.timeout ?? 30000),
    });
  } catch (e) {
    throw trouble("panne", String((e as Error).message));
  }
  if (res.ok) return (await res.json()) as T;
  const detail = await res
    .json()
    .then((x: { error?: { message?: string } }) => x.error?.message ?? "")
    .catch(() => "");
  if (res.status === 401 || res.status === 403 || /api key/i.test(detail)) throw trouble("cle", detail);
  if (res.status === 429) throw trouble("quota", detail);
  if (res.status === 404 || res.status >= 500) throw trouble("panne", `${res.status} ${detail}`);
  throw trouble("refus", detail);
}

// ---------- Text ----------

export type Effort = "MINIMAL" | "LOW" | "MEDIUM" | "HIGH";

interface Ask {
  system?: string;
  contents: Content[];
  tools?: object[];
  /** Ask for JSON that follows this schema. */
  json?: object;
  effort?: Effort;
  /** The strongest free model, or the quickest one. */
  strong?: boolean;
  /** A hard question: the owner may prefer another AI for those. */
  deep?: boolean;
  /** An empty answer is an answer. */
  empty?: boolean;
  timeout?: number;
}

interface Reply {
  candidates?: { content?: Content; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

// Names change over time: the "latest" aliases at the end keep Delta alive when they do.
const STRONG = ["gemini-3.8-flash", "gemini-flash-latest", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"];
const QUICK = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.8-flash", "gemini-flash-latest"];

/** Google's open models: the same key, but an allowance of their own. They read words and pictures. */
export const OPEN = ["gemma-4-31b-it", "gemma-4-26b-a4b-it"];
const isOpen = (model: string) => model.startsWith("gemma");

const chosen = () => (process.env.DELTA_MODELE ? [process.env.DELTA_MODELE] : []);

export interface Answer {
  text: string;
  calls: Call[];
  /** To be sent back untouched: Gemini signs its own thoughts. */
  content: Content;
  model: string;
  /** The service that answered in Google's place. */
  by?: string;
}

/** When several models fail, the most useful thing to tell: a refusal weighs less than an empty purse. */
const WEIGHT: Record<Trouble, number> = { refus: 0, panne: 1, quota: 2, cle: 3 };

/** Asks each model in turn until one answers, then the other AIs. */
export async function think(ask: Ask): Promise<Answer> {
  // A spare mind that has begun an exchange goes on with it: the others would not know its hand.
  const by = ask.contents.findLast((c) => c.by)?.by ?? null;
  const begun = Date.now();
  const allowed = ask.timeout ?? 40000;
  if (by && SPARES.includes(by)) {
    const answer = await stepIn({ ...ask, timeout: allowed }, by);
    if (answer) return answer;
  } else if (ask.deep) {
    const answer = await askDeep({ ...ask, timeout: allowed });
    if (answer) return answer;
  }
  try {
    return await throughGoogle(ask, begun + allowed, by);
  } catch (e) {
    // What Gemini refuses to say is not asked elsewhere.
    if (!(e instanceof GeminiError) || e.trouble === "refus") throw e;
    const answer = await stepIn({ ...ask, timeout: Math.max(20000, begun + allowed - Date.now()) });
    if (answer) return answer;
    throw e;
  }
}

function modelsFor(ask: Ask, by: string | null): string[] {
  const words = ask.contents.every((c) => c.parts.every((p) => !p.inlineData || p.inlineData.mimeType.startsWith("image/")));
  const plain = !ask.tools?.some((t) => !("functionDeclarations" in t));
  const usual = [...chosen(), ...(ask.strong === false ? QUICK : STRONG), ...(words && plain ? OPEN : [])];
  return [...new Set(by && usual.includes(by) ? [by, ...usual] : usual)];
}

async function throughGoogle(ask: Ask, deadline: number, by: string | null): Promise<Answer> {
  let worst: GeminiError | null = null;
  const failed = (e: GeminiError) => {
    if (!worst || WEIGHT[e.trouble] >= WEIGHT[worst.trouble]) worst = e;
  };
  for (const model of modelsFor(ask, by)) {
    const open = isOpen(model);
    const system = [ask.system, open && ask.json ? orderJson(ask.json) : ""].filter(Boolean).join("\n\n");
    for (const effort of ask.effort && !open ? [ask.effort, undefined] : [undefined]) {
      const left = deadline - Date.now();
      if (left < 1500) throw worst ?? trouble("panne");
      try {
        const reply = await gemini<Reply>(`models/${model}:generateContent`, {
          timeout: left,
          body: {
            contents: ask.contents.map(({ role, parts }) => ({ role, parts: open ? unsigned(parts) : parts })),
            ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
            ...(ask.tools?.length ? { tools: ask.tools } : {}),
            generationConfig: {
              ...(ask.json && !open ? { responseMimeType: "application/json", responseSchema: ask.json } : {}),
              ...(effort ? { thinkingConfig: { thinkingLevel: effort } } : {}),
            },
          },
        });
        const content = reply.candidates?.[0]?.content;
        const parts = content?.parts ?? [];
        const text = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim();
        const calls = parts.flatMap((p) => (p.functionCall ? [p.functionCall] : []));
        const end = reply.candidates?.[0]?.finishReason;
        if (!text && !calls.length && !(ask.empty && end === "STOP")) {
          failed(trouble("refus", reply.promptFeedback?.blockReason ?? end ?? "réponse vide"));
          break;
        }
        return { text, calls, content: { role: "model", parts, ...(open ? { by: model } : {}) }, model };
      } catch (e) {
        if (!(e instanceof GeminiError)) throw e;
        failed(e);
        if (e.trouble === "cle") throw e;
        // An older model does not know thinking levels: ask it again without.
        if (e.trouble === "refus" && effort && /think/i.test(e.detail)) continue;
        break;
      }
    }
  }
  throw worst ?? trouble("panne");
}

/** Another model's thoughts and seals mean nothing to an open one. */
const unsigned = (parts: Part[]): Part[] => parts.filter((p) => !p.thought).map((p) => ({ ...p, thoughtSignature: undefined }));

/** One model, asked for a word: for the self-test. */
export async function tryModel(model: string): Promise<void> {
  await gemini(`models/${model}:generateContent`, { timeout: 20000, body: { contents: [{ role: "user", parts: [{ text: "Réponds par ce seul mot : prêt" }] }] } });
}

/** Same, when the answer must be data. */
export async function thinkJson<T>(ask: Ask & { json: object }): Promise<T> {
  const { text } = await think(ask);
  try {
    return jsonIn(text) as T;
  } catch {
    throw trouble("refus", "réponse illisible");
  }
}

/** What was said in a recording. */
export async function transcribe(sound: string, mimeType = "audio/wav"): Promise<string> {
  const type = mimeType.split(";")[0];
  const { text } = await think({
    strong: false,
    empty: true,
    timeout: 25000,
    system:
      "Tu transcris de la parole, le plus souvent en français. Écris exactement ce qui est dit, avec la ponctuation, sans rien ajouter. S'il n'y a pas de parole, écris seulement [silence].",
    contents: [{ role: "user", parts: [{ inlineData: { mimeType: type, data: sound } }, { text: "Transcris." }] }],
  }).catch(async (e) => {
    if (!(e instanceof GeminiError)) throw e;
    if (e.trouble === "refus") return { text: "" };
    const heard = await listen(sound, type);
    if (heard === null) throw e;
    return { text: heard };
  });
  return /^\W*silence\W*$/i.test(text) ? "" : text;
}

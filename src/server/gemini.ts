import "server-only";

// Everything Delta asks of Google's Gemini over plain HTTP: thinking, reading images,
// listening to recordings, speaking a text. The live conversation is in live.ts.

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

export interface Part {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  inlineData?: { mimeType: string; data: string };
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
}
export interface Content {
  role: "user" | "model";
  parts: Part[];
}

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
  timeout?: number;
}

interface Reply {
  candidates?: { content?: Content; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

// Names change over time: the "latest" aliases at the end keep Delta alive when they do.
const STRONG = ["gemini-3.8-flash", "gemini-flash-latest", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"];
const QUICK = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.8-flash", "gemini-flash-latest"];

const chosen = () => (process.env.DELTA_MODELE ? [process.env.DELTA_MODELE] : []);

export interface Answer {
  text: string;
  calls: NonNullable<Part["functionCall"]>[];
  /** To be sent back untouched: Gemini signs its own thoughts. */
  content: Content;
  model: string;
}

/** Asks each model in turn until one answers. */
export async function think(ask: Ask): Promise<Answer> {
  let last: GeminiError = trouble("panne");
  const deadline = Date.now() + (ask.timeout ?? 40000);
  for (const model of [...new Set([...chosen(), ...(ask.strong === false ? QUICK : STRONG)])]) {
    for (const effort of ask.effort ? [ask.effort, undefined] : [undefined]) {
      const left = deadline - Date.now();
      if (left < 1500) throw last;
      try {
        const reply = await gemini<Reply>(`models/${model}:generateContent`, {
          timeout: left,
          body: {
            contents: ask.contents,
            ...(ask.system ? { systemInstruction: { parts: [{ text: ask.system }] } } : {}),
            ...(ask.tools?.length ? { tools: ask.tools } : {}),
            generationConfig: {
              ...(ask.json ? { responseMimeType: "application/json", responseSchema: ask.json } : {}),
              ...(effort ? { thinkingConfig: { thinkingLevel: effort } } : {}),
            },
          },
        });
        const content = reply.candidates?.[0]?.content;
        const parts = content?.parts ?? [];
        const text = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim();
        const calls = parts.flatMap((p) => (p.functionCall ? [p.functionCall] : []));
        if (!text && !calls.length) {
          last = trouble("refus", reply.promptFeedback?.blockReason ?? reply.candidates?.[0]?.finishReason ?? "réponse vide");
          break;
        }
        return { text, calls, content: { role: "model", parts }, model };
      } catch (e) {
        if (!(e instanceof GeminiError)) throw e;
        last = e;
        if (e.trouble === "cle") throw e;
        // An older model does not know thinking levels: ask it again without.
        if (e.trouble === "refus" && effort && /think/i.test(e.detail)) continue;
        break;
      }
    }
  }
  throw last;
}

/** Same, when the answer must be data. */
export async function thinkJson<T>(ask: Ask & { json: object }): Promise<T> {
  const { text } = await think(ask);
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")) as T;
  } catch {
    throw trouble("refus", "réponse illisible");
  }
}

/** What was said in a recording. */
export async function transcribe(sound: string, mimeType = "audio/wav"): Promise<string> {
  const { text } = await think({
    strong: false,
    timeout: 25000,
    system:
      "Tu transcris de la parole, le plus souvent en français. Écris exactement ce qui est dit, avec la ponctuation, sans rien ajouter. S'il n'y a pas de parole, écris seulement [silence].",
    contents: [{ role: "user", parts: [{ inlineData: { mimeType: mimeType.split(";")[0], data: sound } }, { text: "Transcris." }] }],
  }).catch((e) => {
    if (e instanceof GeminiError && e.trouble === "refus") return { text: "" };
    throw e;
  });
  return /^\W*silence\W*$/i.test(text) ? "" : text;
}

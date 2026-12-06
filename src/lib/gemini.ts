import "server-only";

// Google retires model names from time to time: try the configured one, then safe fallbacks.
const MODELS = () =>
  [...new Set([process.env.GEMINI_MODEL, "gemini-2.5-flash", "gemini-flash-latest"].filter(Boolean) as string[])];

export const hasGemini = () => Boolean(process.env.GEMINI_API_KEY);

/** Calls Gemini generateContent and returns the parsed JSON response. */
export async function generate(body: unknown): Promise<{ candidates?: { content?: { parts?: unknown[] } }[] }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY manquante");
  let last = "";
  for (const model of MODELS()) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
    });
    if (res.ok) return res.json();
    last = `Gemini ${model} ${res.status}: ${(await res.text()).slice(0, 300)}`;
    if (res.status !== 404) break; // only an unknown model is worth another try
  }
  throw new Error(last);
}

/** Speech to text: a short French WAV recording → what was said. */
export async function transcribe(wavBase64: string): Promise<string> {
  const data = await generate({
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType: "audio/wav", data: wavBase64 } },
          {
            text: "Transcris exactement ce que dit la personne, en français, avec la ponctuation. Réponds uniquement par la transcription, sans guillemets. S'il n'y a pas de parole, réponds par une chaîne vide.",
          },
        ],
      },
    ],
    generationConfig: { temperature: 0, maxOutputTokens: 1500 },
  });
  const parts = (data.candidates?.[0]?.content?.parts ?? []) as { text?: string }[];
  return parts.map((p) => p.text ?? "").join("").trim();
}

// ---------- Gemini Live: real-time voice ----------

const API = "https://generativelanguage.googleapis.com/v1beta";
export const LIVE_WS =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

let modelCache: { at: number; list: string[] } | null = null;

/**
 * Models that can hold a real-time conversation, best first.
 * Google renames them often, so ask the API instead of hard-coding one.
 */
export async function liveModels(): Promise<string[]> {
  if (modelCache && Date.now() - modelCache.at < 3_600_000) return modelCache.list;
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY manquante");
  const found: string[] = [];
  let page = "";
  for (let i = 0; i < 5; i++) {
    const res = await fetch(`${API}/models?pageSize=1000${page ? `&pageToken=${page}` : ""}`, {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Liste des modèles ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[]; nextPageToken?: string };
    for (const m of data.models ?? []) if (m.supportedGenerationMethods?.includes("bidiGenerateContent")) found.push(m.name);
    if (!data.nextPageToken) break;
    page = data.nextPageToken;
  }
  // Native audio (the most human voice) first, newest first; text-to-speech-only and image models last.
  const score = (n: string) =>
    (n.includes("native-audio") ? 0 : n.includes("live") ? 1 : 2) * 10 +
    (/(preview|exp)/.test(n) ? 1 : 0) +
    (/(tts|image|thinking-dialog)/.test(n) ? 50 : 0);
  const version = (n: string) => Number(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
  const sorted = [...new Set(found)].sort((a, b) => score(a) - score(b) || version(b) - version(a) || b.localeCompare(a));
  const env = process.env.GEMINI_LIVE_MODEL;
  const list = env ? [env.startsWith("models/") ? env : `models/${env}`, ...sorted.filter((m) => !m.endsWith(`/${env}`))] : sorted;
  modelCache = { at: Date.now(), list };
  return list;
}

/** A short-lived, single-use key the phone uses to talk to Gemini directly, so the real key never leaves the server. */
export async function createLiveToken(): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY manquante");
  const now = Date.now();
  const res = await fetch(`${API}/auth_tokens`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      uses: 1,
      expireTime: new Date(now + 30 * 60_000).toISOString(),
      newSessionExpireTime: new Date(now + 2 * 60_000).toISOString(),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const raw = await res.text();
    let msg = raw.slice(0, 200);
    try {
      msg = (JSON.parse(raw) as { error?: { message?: string } }).error?.message ?? msg;
    } catch {}
    throw new Error(`jeton ${res.status} : ${msg}`);
  }
  const data = (await res.json()) as { name?: string };
  if (!data.name) throw new Error("Jeton Live vide");
  return data.name;
}

export const LIVE_VOICE = () => process.env.GEMINI_VOICE || "Charon";

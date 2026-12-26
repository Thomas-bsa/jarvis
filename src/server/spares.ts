import "server-only";
import { fromReply, narrow, orderJson, pick, toMessages, toTools, type Content, type Declared, type Reply } from "@/core/brains";
import { clip } from "@/core/text";
import { db } from "./db";

// The other artificial intelligences that may answer in Gemini's place. Delta only talks to the
// services of this list, at these addresses, and only once the owner has given their key.

interface Service {
  id: string;
  name: string;
  base: string;
  /** How its keys begin. */
  key: RegExp;
  /** Names change over time: the first pattern that finds one wins, then the most recent name. */
  thinks: RegExp[];
  sees: RegExp[];
  hears: RegExp[];
  /** Characters of tool descriptions that its free allowance can bear. */
  room?: number;
}

const SERVICES: Service[] = [
  {
    id: "groq",
    name: "Groq",
    base: "https://api.groq.com/openai/v1",
    key: /^gsk_/,
    thinks: [/gpt-oss-120b/, /qwen.*\d+b/, /llama.*70b/, /gpt-oss/],
    sees: [/qwen3\.[6-9]/, /llama-4/, /vision|-vl/],
    hears: [/whisper-large-v3-turbo/, /whisper/],
    room: 3800,
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    base: "https://openrouter.ai/api/v1",
    key: /^sk-or-/,
    // Chooses by itself a free model that can do what is asked.
    thinks: [/^openrouter\/free$/, /:free$/],
    sees: [/^openrouter\/free$/],
    hears: [],
  },
  {
    id: "mistral",
    name: "Mistral",
    base: "https://api.mistral.ai/v1",
    key: /^[A-Za-z0-9]{32}$/,
    thinks: [/^mistral-medium-latest$/, /^mistral-small-latest$/, /^mistral-.*latest$/],
    sees: [/^mistral-medium-latest$/, /^mistral-small-latest$/],
    hears: [/^voxtral-mini-transcribe-\d+$/, /^voxtral-mini.*latest$/],
  },
  {
    id: "openai",
    name: "OpenAI",
    base: "https://api.openai.com/v1",
    key: /^sk-(?!or-)/,
    thinks: [/^gpt-\d+(?:\.\d+)?-(?:luna|mini)$/, /^gpt-\d+(?:\.\d+)?$/],
    sees: [/^gpt-\d+(?:\.\d+)?-(?:luna|mini)$/, /^gpt-\d+(?:\.\d+)?$/],
    hears: [/^gpt-.*-mini-transcribe$/, /^whisper-1$/],
  },
];
export const SPARES = SERVICES.map((s) => s.id);

/** Tests bring their own. */
const baseOf = (s: Service) => (process.env.DELTA_SPARE_URL ? `${process.env.DELTA_SPARE_URL}/${s.id}` : s.base);

type Trouble = "cle" | "credit" | "quota" | "modele" | "panne" | "refus";
export class SpareError extends Error {
  trouble: Trouble;
  /** Seconds to wait, when the service says so. */
  wait: number;
  constructor(trouble: Trouble, message: string, wait = Infinity) {
    super(message);
    this.trouble = trouble;
    this.wait = wait;
  }
}

async function call<T>(s: Service, key: string, path: string, { body, timeout }: { body?: object; timeout: number }): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch(`${baseOf(s)}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${key}`, ...(body && !form ? { "Content-Type": "application/json" } : {}) },
    body: form ? body : body && JSON.stringify(body),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(timeout),
  }).catch(() => null);
  if (!res) throw new SpareError("panne", `${s.name} ne répond pas.`);
  if (res.ok) return (await res.json()) as T;
  const said = await res.text().catch(() => "");
  if (/model/i.test(said) && (res.status === 404 || /not.?found|decommission|does not exist|not a valid|deprecat/i.test(said))) throw new SpareError("modele", `${s.name} n'a plus ce modèle.`);
  if (res.status === 401 || res.status === 403) throw new SpareError("cle", `${s.name} refuse cette clé.`);
  if (res.status === 402) throw new SpareError("credit", `${s.name} demande du crédit pour répondre.`);
  if (res.status === 429 || res.status === 413) throw new SpareError("quota", `Le quota de ${s.name} est épuisé pour le moment.`, res.status === 429 ? Number(res.headers.get("retry-after") ?? NaN) || Infinity : Infinity);
  if (res.status >= 500 || res.status === 404) throw new SpareError("panne", `${s.name} ne répond pas pour le moment.`);
  throw new SpareError("refus", `${s.name} a refusé cette demande (${clip(said.replace(/\s+/g, " "), 160)}).`);
}

// ---------- Keys ----------

interface Spare {
  service: Service;
  key: string;
  thinks: string;
  sees: string;
  hears: string;
}
const place = (id: string) => `ia-${id}`;

export async function spares(): Promise<Spare[]> {
  const kept = await db.all("secret", { ids: SPARES.map(place) });
  return SERVICES.flatMap((service) => {
    const s = kept.find((k) => k.id === place(service.id));
    return s ? [{ service, key: s.key, thinks: s.thinks, sees: s.sees, hears: s.hears }] : [];
  });
}

export const serviceOf = (id: string) => SERVICES.find((s) => s.id === id) ?? null;

const offered = async (s: Service, key: string): Promise<string[]> =>
  ((await call<{ data?: { id?: string }[] }>(s, key, "models", { timeout: 12000 })).data ?? []).flatMap((m) => (m.id ? [m.id] : []));

/** What this key gives access to, as Delta would use it. The model that the owner chose stays. */
async function settle(s: Service, key: string, chosen = ""): Promise<Spare> {
  const names = await offered(s, key);
  const thinks = names.includes(chosen) ? chosen : pick(names, s.thinks);
  if (!thinks) throw new SpareError("modele", `${s.name} ne propose aucun modèle que Delta sache utiliser.`);
  return { service: s, key, thinks, sees: pick(names, s.sees), hears: pick(names, s.hears) };
}

const keep = ({ service, ...rest }: Spare) => db.put("secret", place(service.id), rest);

/** A key is tried for real before it is kept. */
export async function plug(id: string, key: string): Promise<Spare> {
  const s = serviceOf(id);
  if (!s) throw new SpareError("refus", "Ce service n'est pas dans la liste.");
  const spare = await settle(s, key);
  await ask(spare, { contents: [{ role: "user", parts: [{ text: "Réponds par ce seul mot : prêt" }] }], timeout: 40000 });
  await keep(spare);
  return spare;
}

export async function unplug(id: string): Promise<void> {
  if (!serviceOf(id)) return;
  await db.remove("secret", place(id));
  if ((await deepOne()) === id) await setDeep(null);
}

export async function modelsOf(id: string): Promise<string[]> {
  const spare = (await spares()).find((s) => s.service.id === id);
  if (!spare) return [];
  const names = await offered(spare.service, spare.key);
  // Voices, images, sorting: not minds.
  return names.filter((n) => !/whisper|transcri|tts|audio|speech|orpheus|embed|moderation|guard|safeguard|image|dall|sora|realtime|ocr|voxtral|rerank|search|computer|instruct-base/i.test(n)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

export async function chooseModel(id: string, model: string): Promise<void> {
  const spare = (await spares()).find((s) => s.service.id === id);
  if (!spare || !(await modelsOf(id)).includes(model)) throw new SpareError("modele", "Ce modèle n'est plus proposé.");
  const next = { ...spare, thinks: model };
  await ask(next, { contents: [{ role: "user", parts: [{ text: "Réponds par ce seul mot : prêt" }] }], timeout: 40000 });
  await keep(next);
}

/** The service that the owner prefers for hard questions, before Gemini. */
export async function deepOne(): Promise<string | null> {
  const id = (await db.get("state", "reflexion"))?.service;
  return typeof id === "string" ? id : null;
}
export const setDeep = (id: string | null) => (id && serviceOf(id) ? db.put("state", "reflexion", { service: id }) : db.remove("state", "reflexion").then(() => undefined));

// ---------- Thinking ----------

export interface SpareAsk {
  system?: string;
  contents: Content[];
  tools?: object[];
  json?: object;
  timeout?: number;
}
export interface SpareAnswer {
  text: string;
  calls: { id?: string; name: string; args?: Record<string, unknown> }[];
  content: Content;
  model: string;
  by: string;
}

/** These services read words and pictures. Recordings, PDF files and Google's own search are beyond them. */
export function able({ contents, tools }: SpareAsk): boolean {
  if (tools?.some((t) => !("functionDeclarations" in t))) return false;
  return contents.every((c) => c.parts.every((p) => !p.inlineData || p.inlineData.mimeType.startsWith("image/")));
}

const FEWER = "Une autre IA te remplace un moment, avec une partie seulement de tes outils. S'il t'en manque un, dis-le simplement, sans faire semblant.";
const nap = (seconds: number) => new Promise((ok) => setTimeout(ok, seconds * 1000));

async function ask(spare: Spare, { system, contents, tools, json, timeout = 40000 }: SpareAsk): Promise<SpareAnswer> {
  const { service: s, key } = spare;
  const pictures = contents.some((c) => c.parts.some((p) => p.inlineData));
  const all = (tools ?? []).flatMap((t) => (t as { functionDeclarations: Declared[] }).functionDeclarations);
  const words = contents.flatMap((c) => c.parts.map((p) => (p.thought ? "" : (p.text ?? "")))).slice(-3).join(" ");
  const few = s.room ? narrow(all, words, s.room) : all;
  const order = [system, few.length < all.length ? FEWER : "", json ? orderJson(json) : ""].filter(Boolean).join("\n\n");
  const deadline = Date.now() + timeout;

  const once = async (model: string) => {
    if (!model) throw new SpareError("modele", `${s.name} ne sait pas regarder une image.`);
    const r = await call<{ choices?: { message?: Reply }[]; model?: string }>(s, key, "chat/completions", {
      timeout: Math.max(5000, deadline - Date.now()),
      body: { model, messages: toMessages(order, contents), ...(few.length ? { tools: toTools(few) } : {}) },
    });
    const answer = fromReply(r.choices?.[0]?.message ?? {}, s.id);
    if (!answer.text && !answer.calls.length) throw new SpareError("panne", `${s.name} n'a rien répondu.`);
    return { ...answer, model: r.model ?? model, by: s.name };
  };
  try {
    return await once(pictures ? spare.sees : spare.thinks);
  } catch (e) {
    if (!(e instanceof SpareError)) throw e;
    if (e.trouble === "quota" && e.wait <= 12 && Date.now() + e.wait * 1000 + 6000 < deadline) {
      await nap(e.wait);
      return once(pictures ? spare.sees : spare.thinks);
    }
    if (e.trouble !== "modele") throw e;
    // The model is gone: see what the service offers today.
    const next = await settle(s, key, "");
    await keep(next);
    return once(pictures ? next.sees : next.thinks);
  }
}

/** The first spare mind that answers, or null. `first` goes before the others. */
export async function stepIn(question: SpareAsk, first: string | null = null): Promise<SpareAnswer | null> {
  if (!able(question)) return null;
  const all = await spares().catch(() => []);
  for (const spare of all.sort((a, b) => Number(b.service.id === first) - Number(a.service.id === first))) {
    try {
      return await ask(spare, question);
    } catch (e) {
      console.error("spare", spare.service.id, (e as Error).message);
    }
  }
  return null;
}

/** Only this one, for hard questions that the owner prefers to give it. */
export async function askDeep(question: SpareAsk): Promise<SpareAnswer | null> {
  const id = await deepOne().catch(() => null);
  const spare = id && able(question) ? (await spares()).find((s) => s.service.id === id) : null;
  if (!spare) return null;
  return ask(spare, question).catch((e: Error) => {
    console.error("spare", id, e.message);
    return null;
  });
}

/** What is said in a recording, or null when nobody else can listen. */
export async function listen(sound: string, mimeType: string): Promise<string | null> {
  for (const { service, key, hears } of await spares().catch(() => [])) {
    if (!hears) continue;
    const form = new FormData();
    const kind = /ogg|webm|mp3|mpeg|mp4|flac/.exec(mimeType)?.[0] ?? "wav";
    form.append("file", new Blob([Buffer.from(sound, "base64")], { type: mimeType }), `parole.${kind === "mpeg" ? "mp3" : kind}`);
    form.append("model", hears);
    try {
      const { text } = await call<{ text?: string }>(service, key, "audio/transcriptions", { body: form, timeout: 25000 });
      return (text ?? "").trim();
    } catch (e) {
      console.error("spare ear", service.id, (e as Error).message);
    }
  }
  return null;
}

/** For the self-test: each one is asked for real. */
export async function trySpares(): Promise<{ name: string; model: string; ms: number; trouble: string }[]> {
  return Promise.all(
    (await spares()).map(async (spare) => {
      const start = Date.now();
      const trouble = await ask(spare, { contents: [{ role: "user", parts: [{ text: "Réponds par ce seul mot : prêt" }] }], timeout: 25000 }).then(
        () => "",
        (e: Error) => e.message
      );
      return { name: spare.service.name, model: spare.thinks, ms: Date.now() - start, trouble };
    })
  );
}

export interface SpareState {
  id: string;
  name: string;
  model: string;
  hears: boolean;
  sees: boolean;
  deep: boolean;
}

/** What the settings show: never the key. */
export async function spareState(): Promise<SpareState[]> {
  const [all, deep] = await Promise.all([spares(), deepOne()]);
  return all.map((s) => ({ id: s.service.id, name: s.service.name, model: s.thinks, hears: Boolean(s.hears), sees: Boolean(s.sees), deep: s.service.id === deep }));
}

/** Which service this key belongs to, by its shape. */
export const ownerOf = (key: string) => SERVICES.find((s) => s.key.test(key))?.id ?? null;

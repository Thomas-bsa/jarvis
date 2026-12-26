import { stems } from "./recall";
import { fold } from "./text";

// Delta thinks with Gemini. When Gemini has run out of free requests, another AI steps in, in
// the middle of a conversation if need be. The others share one way of writing a conversation
// ("chat completions"): this file translates to and from it. No network here, only words.

export interface Call {
  id?: string;
  name: string;
  args?: Record<string, unknown>;
}
export interface Part {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  inlineData?: { mimeType: string; data: string };
  functionCall?: Call;
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
}
export interface Content {
  role: "user" | "model";
  parts: Part[];
  /** The spare mind that wrote this: the exchange goes on with it. */
  by?: string;
}

interface Schema {
  type?: string;
  description?: string;
  enum?: string[];
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
}
export interface Declared {
  name: string;
  description: string;
  parameters?: Schema;
}

// ---------- Before ----------

export interface Message {
  role: "system" | "user" | "assistant" | "tool";
  content: string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[] | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

const spoken = (parts: Part[]) =>
  parts
    .filter((p) => p.text && !p.thought)
    .map((p) => p.text)
    .join("\n");

export function toMessages(system: string | undefined, contents: Content[]): Message[] {
  const out: Message[] = system ? [{ role: "system", content: system }] : [];
  // Each service has its own idea of an identifier. Nine letters and digits suit them all.
  const waiting: { id: string; was?: string; name: string }[] = [];
  let n = 0;
  for (const { role, parts } of contents) {
    const text = spoken(parts);
    if (role === "model") {
      const calls = parts.flatMap(({ functionCall: call }) => {
        if (!call) return [];
        const id = `delta${String(++n).padStart(4, "0")}`;
        waiting.push({ id, was: call.id, name: call.name });
        return [{ id, type: "function" as const, function: { name: call.name, arguments: JSON.stringify(call.args ?? {}) } }];
      });
      if (text || calls.length) out.push({ role: "assistant", content: text || null, ...(calls.length ? { tool_calls: calls } : {}) });
      continue;
    }
    for (const { functionResponse: r } of parts) {
      const at = r ? waiting.findIndex((w) => (r.id && w.was ? w.was === r.id : w.name === r.name)) : -1;
      if (!r || at < 0) continue;
      out.push({ role: "tool", tool_call_id: waiting.splice(at, 1)[0].id, content: String(r.response.output ?? r.response.error ?? JSON.stringify(r.response)) });
    }
    const images = parts.flatMap(({ inlineData: d }) => (d ? [{ type: "image_url" as const, image_url: { url: `data:${d.mimeType};base64,${d.data}` } }] : []));
    if (images.length) out.push({ role: "user", content: [...images, { type: "text", text: text || "Regarde." }] });
    else if (text) out.push({ role: "user", content: text });
  }
  return out;
}

/** Gemini writes the names of types in capitals. */
export function plainSchema(s: Schema): Schema {
  return {
    ...s,
    ...(s.type ? { type: s.type.toLowerCase() } : {}),
    ...(s.items ? { items: plainSchema(s.items) } : {}),
    ...(s.properties ? { properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, plainSchema(v)])) } : {}),
  };
}

export const toTools = (tools: Declared[]) =>
  tools.map((t) => ({
    type: "function" as const,
    function: { name: t.name, description: t.description, parameters: t.parameters ? plainSchema(t.parameters) : { type: "object", properties: {} } },
  }));

/** Not every model can be held to a format: this one is simply asked for. */
export const orderJson = (schema: object) =>
  `Réponds seulement par un objet JSON valide, sans un mot avant ni après. Il suit exactement ce schéma : ${JSON.stringify(plainSchema(schema as Schema))}`;

/** What is asked for most often, when the words give no better clue. */
const USUAL = ["agenda_consulter", "rappel_creer", "liste_ajouter", "memoire_chercher", "web_chercher", "agenda_ajouter", "liste_consulter", "memoire_retenir", "meteo", "note_enregistrer"];

/**
 * A free service may only read a little at a time. Keeps the tools that these words call for,
 * then the usual ones, within `room` characters.
 */
export function narrow(tools: Declared[], words: string, room: number): Declared[] {
  const size = (t: Declared) => JSON.stringify(t).length;
  if (tools.reduce((n, t) => n + size(t), 0) <= room) return tools;
  const wanted = stems(words);
  const ranked = tools
    .map((t) => {
      const said = ` ${fold(JSON.stringify(t))}`;
      return { t, score: 2 * wanted.filter((w) => said.includes(` ${w}`)).length + (USUAL.includes(t.name) ? 1 : 0) };
    })
    .sort((a, b) => b.score - a.score);
  const kept = new Set<Declared>();
  let left = room;
  for (const { t } of ranked) {
    if (size(t) > left) continue;
    kept.add(t);
    left -= size(t);
  }
  return tools.filter((t) => kept.has(t));
}

// ---------- After ----------

export interface Reply {
  content?: string | { type?: string; text?: string }[] | null;
  tool_calls?: { function?: { name?: string; arguments?: unknown } }[] | null;
}

const read = (given: unknown): Record<string, unknown> => {
  if (given && typeof given === "object") return given as Record<string, unknown>;
  try {
    const x: unknown = JSON.parse(String(given || "{}"));
    return x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

export function fromReply(m: Reply, by: string): { text: string; calls: Call[]; content: Content } {
  const raw = typeof m.content === "string" ? m.content : (m.content ?? []).map((p) => (p.type === "text" ? (p.text ?? "") : "")).join("");
  // Open models sometimes think out loud.
  const text = raw.replace(/<think(?:ing)?>[\s\S]*?(?:<\/think(?:ing)?>|$)/gi, "").trim();
  const calls = (m.tool_calls ?? []).flatMap((c, i) => (c.function?.name ? [{ id: `${by}-${i}`, name: c.function.name, args: read(c.function.arguments) }] : []));
  return { text, calls, content: { role: "model", by, parts: [...(text ? [{ text }] : []), ...calls.map((functionCall) => ({ functionCall }))] } };
}

/** The data in an answer, whatever the model has put around it. */
export function jsonIn(text: string): unknown {
  const bare = text.replace(/```(?:json)?/gi, "").trim();
  try {
    return JSON.parse(bare);
  } catch {
    const from = bare.search(/[[{]/);
    const to = Math.max(bare.lastIndexOf("}"), bare.lastIndexOf("]"));
    if (from < 0 || to < from) throw new Error("Aucune donnée dans la réponse.");
    return JSON.parse(bare.slice(from, to + 1));
  }
}

/** The first of these names that the service offers, in order of preference. */
export function pick(names: string[], wanted: RegExp[]): string {
  for (const re of wanted) {
    const found = names.filter((n) => re.test(n)).sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
    if (found.length) return found[0];
  }
  return "";
}

/** Tools speak to Delta, and tell it what to do next. This keeps what they have found or done, for when no mind is left to phrase it. */
export const unprompted = (message: string): string =>
  message
    .replace(/\s*\([^()]*(?:réponds|consigne)[^()]*\)/gi, "")
    .replace(/À dire avec tes mots : /g, "")
    .split("\n")
    .map((l) =>
      l
        .split(/(?<=[.!?])\s+/)
        .filter((s) => !/^(?:Dis|Demande|Réponds|Commente|Exécute|N'invente|Ne|Montre|Propose|Préviens|Lis|Résume|Après un oui)\b/.test(s))
        .join(" ")
    )
    .join("\n")
    .trim();

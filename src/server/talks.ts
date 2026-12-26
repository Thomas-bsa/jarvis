import "server-only";
import { scrub } from "@/core/secrets";
import { clip, fold, likeness } from "@/core/text";
import { clock, dayOf, hourOf, longDay, toLocal } from "@/core/time";
import type { Line, Profile } from "@/core/types";
import { db, type Doc } from "./db";
import { thinkJson } from "./gemini";
import { nameOf } from "./memory";
import { getProfile } from "./profile";

// What stays of a conversation: its words, then a title, a summary, and what Delta
// learned about its owner.

const MINUTE = 60 * 1000;

export const worthKeeping = (p: Profile) => p.keepTalks || p.learn;

/** What a device sends, while a conversation goes on or once it is over. */
export interface Heard {
  id?: unknown;
  debut?: unknown;
  /** When its last word was said: a phone may only be able to send it the next day. */
  vers?: unknown;
  lignes?: unknown;
  fin?: unknown;
}

const goodId = (id: unknown): id is string => typeof id === "string" && /^[\w-]{8,40}$/.test(id);
const goodDate = (v: unknown): number | null => {
  const t = Date.parse(String(v));
  return Number.isNaN(t) ? null : Math.min(t, Date.now());
};

function clean(raw: unknown): Line[] {
  const out: Line[] = [];
  for (const l of Array.isArray(raw) ? (raw as Partial<Line>[]) : []) {
    // A password said aloud must not stay in Delta's memory.
    const text = typeof l?.text === "string" ? scrub(l.text.trim().slice(0, 4000)) : "";
    if (text) out.push({ who: l.who === "moi" ? "moi" : "delta", text });
  }
  return out.slice(-2000);
}

/** Something was said, beyond "Oui ?". Google does not always send back the owner's words. */
const said = (lines: Line[]) => lines.some((l) => l.who === "moi") || lines.length > 1;

const size = (lines: Line[]) => lines.reduce((n, l) => n + l.text.length, 0);

/** Keeps what was said so far. Returns the conversation's id once it is safe. */
export async function saveTalk(h: Heard): Promise<string | null> {
  if (!goodId(h.id)) return null;
  const lines = clean(h.lignes);
  const start = goodDate(h.debut);
  if (start === null || !said(lines)) return null;
  const before = await db.get("talk", h.id);
  // The same words may arrive twice, by two ways: the second one must not undo the summary.
  if (before && before.lines.length >= lines.length && size(before.lines) >= size(lines)) return h.id;
  const first = lines.find((l) => l.who === "moi") ?? lines[1];
  await db.put("talk", h.id, {
    start: new Date(start).toISOString(),
    end: new Date(Math.max(start, goodDate(h.vers) ?? Date.now())).toISOString(),
    lines,
    title: clip(first.text, 60),
    summary: "",
    digested: false,
  });
  return h.id;
}

// ---------- Summing up ----------

interface Digest {
  titre?: string;
  resume?: string;
  faits?: string[];
  corrections?: { numero?: number; fait?: string }[];
}

const SCHEMA = {
  type: "OBJECT",
  properties: {
    titre: { type: "STRING", description: "six mots au plus, sans point final" },
    resume: { type: "STRING", description: "deux à cinq phrases, 110 mots au plus" },
    faits: { type: "ARRAY", items: { type: "STRING" }, description: "ce que cette conversation apprend de nouveau et de durable" },
    corrections: {
      type: "ARRAY",
      description: "faits déjà connus que cette conversation rend faux ou incomplets ; presque toujours vide",
      items: {
        type: "OBJECT",
        properties: { numero: { type: "INTEGER", description: "numéro du fait connu" }, fait: { type: "STRING", description: "le fait à jour, en une phrase complète" } },
        required: ["numero", "fait"],
      },
    },
  },
  required: ["titre", "resume", "faits"],
};

const instructions = (name: string, known: string) => `Tu tiens la mémoire de Delta, l'assistant personnel de ${name}. Delta relira ce que tu écris avant chaque nouvelle conversation : c'est ainsi qu'il se souvient. On te donne une conversation ; écris un titre, un résumé, et ce qu'elle apprend sur ${name}.

Résumé : de quoi ils ont parlé, ce que ${name} a dit, demandé et décidé, ce que Delta a répondu d'important, ce qui reste en suspens. Garde les noms, les nombres, les lieux et les dates exacts. Écris les dates en entier (« le 3 janvier 2027 »), jamais « demain » ni « lundi prochain ».

Faits : tout ce qui sera encore utile dans un mois pour bien connaître ${name} : proches et animaux (avec leur nom et leur lien), études, travail, lieux, goûts, habitudes, projets, objectifs, objets, contraintes, dates importantes, et ce que ${name} confie de sa vie quand cela dure. Une phrase complète et précise par fait, qui se comprend seule. Seulement ce que ${name} a dit ou confirmé, jamais une supposition. Pas les demandes du moment, ni les rendez-vous, ni les tâches. Jamais de mot de passe, de code ou de numéro de carte.

Faits déjà connus, à ne pas répéter. Si l'un d'eux n'est plus vrai ou se précise, corrige-le par son numéro au lieu d'en ajouter un autre :
${known || "(aucun)"}`;

export async function digest(id: string): Promise<void> {
  const [talk, profile] = await Promise.all([db.get("talk", id), getProfile()]);
  if (!talk || talk.digested) return;
  const mine = talk.lines.filter((l) => l.who === "moi").reduce((n, l) => n + l.text.length, 0);
  if (mine < 12 && talk.lines.length < 4) {
    // "Bonjour, au revoir": the words themselves are the best summary.
    if (profile.keepTalks) await db.patch("talk", id, { digested: true });
    else await db.remove("talk", id);
    return;
  }
  if (!(await alone(id))) return;
  try {
    await write(talk, profile);
  } finally {
    await db.remove("mark", `resume:${id}`);
  }
}

/** Two devices may ask at once: the same words are summed up once. A server stopped halfway does not hold the place for ever. */
async function alone(id: string): Promise<boolean> {
  const mark = `resume:${id}`;
  if (await db.claim("mark", mark, {})) return true;
  const old = await db.get("mark", mark);
  if (!old || Date.now() - Date.parse(old.created) < 5 * MINUTE) return false;
  await db.remove("mark", mark);
  return db.claim("mark", mark, {});
}

async function write(talk: Doc<"talk">, profile: Profile): Promise<void> {
  const name = nameOf(profile);
  const facts = profile.learn ? await db.all("fact") : [];
  const listed = facts.slice(-150);
  const begun = toLocal(new Date(talk.start), profile.city.tz);
  const words = talk.lines.map((l) => `${l.who === "moi" ? name : "Delta"} : ${l.text}`).join("\n");
  const d = await thinkJson<Digest>({
    strong: false,
    timeout: 40000,
    json: SCHEMA,
    system: instructions(name, listed.map((f, i) => `${i + 1}. ${f.text}`).join("\n")),
    contents: [{ role: "user", parts: [{ text: `Conversation du ${longDay(dayOf(begun))} ${begun.slice(0, 4)} à ${clock(hourOf(begun))} :\n${words.length > 40000 ? `${words.slice(0, 12000)}\n(…)\n${words.slice(-28000)}` : words}` }] }],
  });
  if (profile.learn) await learn(d, facts, listed);
  if (profile.keepTalks) await db.patch("talk", talk.id, { title: clip(d.titre || talk.title, 80), summary: clip(d.resume ?? "", 900), digested: true });
  else await db.remove("talk", talk.id);
}

async function learn(d: Digest, facts: Doc<"fact">[], listed: Doc<"fact">[]): Promise<void> {
  const known = facts.map((f) => f.text);
  const changed = new Set<string>();
  for (const c of (d.corrections ?? []).slice(0, 6)) {
    const old = listed[Math.round(Number(c.numero)) - 1];
    const text = clip(String(c.fait ?? ""), 300);
    if (!old || text.length < 8 || changed.has(old.id) || fold(text) === fold(old.text)) continue;
    changed.add(old.id);
    known.push(text);
    await db.patch("fact", old.id, { text, was: old.text });
  }
  for (const raw of (d.faits ?? []).slice(0, 12)) {
    const text = clip(String(raw), 300);
    if (text.length < 8 || known.some((k) => fold(k) === fold(text) || likeness(text, k) > 0.85)) continue;
    known.push(text);
    await db.add("fact", { text, from: "appris" });
  }
}

/** Summaries that could not be written (closed tab, empty quota) are written later. */
export async function digestPending(max = 1, { now = false } = {}): Promise<number> {
  const state = await db.get("state", "resumes").catch(() => null);
  // Google refused a moment ago: leave its quota alone for a while.
  if (!now && Date.now() - Number(state?.failed ?? 0) < 10 * MINUTE) return 0;
  const waiting = (await db.all("talk", { newest: true, limit: 60, omit: ["lines"] })).filter((t) => !t.digested && Date.now() - Date.parse(t.end) > 3 * MINUTE);
  let n = 0;
  for (const t of waiting.slice(0, max)) {
    await sumUp(t.id);
    n++;
  }
  return n;
}

/** Same as digest(), and remembers whether it worked. */
export async function sumUp(id: string): Promise<void> {
  try {
    await digest(id);
    await db.put("state", "resumes", { failed: 0 });
  } catch (e) {
    await db.put("state", "resumes", { failed: Date.now(), why: (e as Error).message.slice(0, 200) }).catch(() => {});
    throw e;
  }
}

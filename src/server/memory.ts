import "server-only";
import { passages, retell, stems } from "@/core/recall";
import { scrub } from "@/core/secrets";
import { clip, likeness } from "@/core/text";
import { ago, clock, dayOf, hourOf, nearDay, now, toLocal } from "@/core/time";
import type { Day, Line, Profile } from "@/core/types";
import { db, type Doc } from "./db";
import { thinkJson } from "./gemini";

// What Delta remembers of everything that was said. The last words are always in front of
// it, whole: nothing waits for a summary. Older conversations are there in short, and all
// of them can be searched, however old.

const HOUR = 3600 * 1000;
const RECENT = 12 * HOUR;

type Heard = Doc<"talk">;
export const nameOf = (p: Profile) => p.name || "La personne";

/** "Oui, Ada ?" teaches nothing. */
function afterHello(lines: Line[]): Line[] {
  const first = lines.findIndex((l) => l.who === "moi");
  return first > 0 ? lines.slice(first) : lines;
}

/** The conversations, for the start of a new one. `except` is the one going on. */
export async function lastTalks(p: Profile, except: string | null = null): Promise<string | null> {
  const [whole, all] = await Promise.all([
    db.all("talk", { newest: true, limit: 6 }),
    db.all("talk", { newest: true, limit: 24, omit: ["lines"] }),
  ]);
  const tz = p.city.tz;
  const current = now(tz);
  const when = (t: { start: string; end: string }) => ago(toLocal(new Date(t.end), tz), current);
  const known = new Map(whole.filter((t) => t.id !== except && t.lines?.length).map((t) => [t.id, t]));

  // The most recent ones first, word for word.
  const shown = new Set<string>();
  const words: string[] = [];
  let room = 5200;
  for (const t of known.values()) {
    const first = words.length === 0;
    if (!first && (room < 500 || Date.now() - Date.parse(t.end) > RECENT)) break;
    const text = retell(afterHello(t.lines), nameOf(p), Math.min(room, first ? 3200 : 1300));
    const cut = text.includes("(…)") && t.summary ? `En résumé : ${clip(t.summary, 500)}\n` : "";
    words.push(`[${when(t)}${t.digested && t.title ? `, « ${t.title} »` : ""}]\n${cut}${text}`);
    room -= text.length + cut.length;
    shown.add(t.id);
  }

  // The others, in short.
  const older: string[] = [];
  room = 4200;
  for (const t of all) {
    if (t.id === except || shown.has(t.id)) continue;
    const gist = t.summary || (known.has(t.id) ? retell(known.get(t.id)!.lines, nameOf(p), 300).replace(/\n/g, " / ") : t.title);
    const text = `- ${when(t)} : ${clip(gist, 360)}`;
    if (older.length === 16 || (room -= text.length) < 0) break;
    older.push(text);
  }

  if (!words.length && !older.length) return null;
  return [
    words.length ? `## Vos derniers échanges, mot pour mot (le plus récent d'abord)\n${words.join("\n\n")}` : "",
    older.length ? `## Avant cela\n${older.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---------- Searching ----------

export interface Quest {
  wanted: string;
  /** What was said between these days, whatever the words. */
  from?: Day | null;
  to?: Day | null;
  /** The conversation going on, to name it for what it is. */
  talk?: string | null;
}

const LIMIT = 4200;

function heading(t: Heard, p: Profile, going: string | null | undefined): string {
  if (t.id === going) return "[plus tôt dans cette conversation]";
  const start = toLocal(new Date(t.start), p.city.tz);
  const day = nearDay(dayOf(start), dayOf(now(p.city.tz)));
  return `[${day} à ${clock(hourOf(start))}${t.digested && t.title ? `, « ${t.title} »` : ""}]`;
}

const quote = (t: Heard, from: number, to: number, p: Profile) => retell(t.lines.slice(from, to + 1), nameOf(p), 900);

/** What was said on some days, in order. */
async function between(from: Day, to: Day, p: Profile, going: string | null | undefined): Promise<string[]> {
  const tz = p.city.tz;
  const days = (await db.all("talk", { newest: true, limit: 600, omit: ["lines"] })).filter((t) => {
    const day = dayOf(toLocal(new Date(t.start), tz));
    return day >= from && day <= to;
  });
  const out: string[] = [];
  const room = Math.max(280, Math.min(1500, Math.floor(LIMIT / Math.max(1, days.length))));
  for (const light of days.slice(0, 14).reverse()) {
    const t = light.summary && days.length > 3 ? null : await db.get("talk", light.id);
    out.push(`${heading({ ...light, lines: [] }, p, going)}\n${t?.lines?.length ? retell(t.lines, nameOf(p), room) : clip(light.summary || light.title, room)}`);
  }
  return out;
}

/** The words did not match: Gemini reads the list of conversations and says where to look. */
async function guess(wanted: string, p: Profile): Promise<Heard[]> {
  const all = (await db.all("talk", { newest: true, limit: 220, omit: ["lines"] })).filter((t) => t.summary);
  if (!all.length) return [];
  const list = all.map((t, i) => `${i + 1}. ${toLocal(new Date(t.start), p.city.tz).slice(0, 10)}, ${t.title} : ${clip(t.summary, 260)}`).join("\n");
  const { numeros } = await thinkJson<{ numeros?: number[] }>({
    strong: false,
    timeout: 7000,
    json: { type: "OBJECT", properties: { numeros: { type: "ARRAY", items: { type: "INTEGER" } } }, required: ["numeros"] },
    system: "On te donne la liste numérotée des conversations passées d'une personne, puis ce qu'on y cherche. Réponds par les numéros des conversations qui peuvent contenir la réponse, la plus probable d'abord, trois au plus. Aucune ne convient ? Une liste vide.",
    contents: [{ role: "user", parts: [{ text: `${list}\n\nOn cherche : ${wanted}` }] }],
  });
  const ids = (numeros ?? []).slice(0, 3).flatMap((n) => all[Math.round(Number(n)) - 1]?.id ?? []);
  return (await Promise.all(ids.map((id) => db.get("talk", id)))).filter((t): t is Heard => t !== null);
}

/** Searches everything: facts, notes, and every conversation ever kept. */
export async function searchMemory(quest: Quest, p: Profile): Promise<string | null> {
  const found = await look(quest, p);
  // A password written by hand in a note stays in that note.
  return found && scrub(found);
}

async function look(quest: Quest, p: Profile): Promise<string | null> {
  const { wanted, talk: going } = quest;
  const keys = stems(wanted);
  const from = quest.from ?? quest.to ?? null;
  const to = quest.to ?? from;
  const parts: string[] = [];

  if (from && to) {
    const said = await between(from, to < from ? from : to, p, going);
    if (said.length) parts.push(`Conversations\n${said.join("\n\n")}`);
  }
  // "What did I tell you?": no word to look for, so the last days, or the days asked for.
  if (!keys.length) return parts[0] ?? lastTalks(p);

  const [{ fact, note }, talks] = await Promise.all([db.several("fact", "note"), from ? [] : db.search("talk", keys, 40)]);
  const facts = fact.map((f) => ({ score: likeness(wanted, f.text), text: f.text })).filter((x) => x.score > 0.34).sort((a, b) => b.score - a.score).slice(0, 6);
  if (facts.length) parts.unshift(`Ce que tu sais\n${facts.map((f) => `- ${f.text}`).join("\n")}`);
  const notes = note
    .map((n) => ({ n, score: Math.max(likeness(wanted, n.title) + 0.1, likeness(wanted, `${n.title} ${n.body}`)) }))
    .filter((x) => x.score > 0.4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);
  if (notes.length) parts.push(`Notes\n${notes.map(({ n }) => `« ${n.title} » : ${clip(n.body, 700)}`).join("\n")}`);

  // The question itself has just been said: it is not the answer.
  const newest = talks.map((t) => (t.id === going ? { ...t, lines: t.lines.slice(0, -6) } : t)).sort((a, b) => b.created.localeCompare(a.created));
  const found = passages(wanted, newest);
  const said = found.map((x) => `${heading(newest[x.talk], p, going)}\n${quote(newest[x.talk], x.from, x.to, p)}`);
  const sure = (found[0]?.score ?? 0) > 0.6 || (facts[0]?.score ?? 0) > 0.7;
  if (!from && !sure) {
    const guessed = await guess(wanted, p).catch(() => []);
    for (const t of guessed) {
      if (found.some((x) => newest[x.talk].id === t.id)) continue;
      said.push(`${heading(t, p, going)}\n${clip(t.summary, 500)}\n${retell(t.lines, nameOf(p), 700)}`);
    }
  }
  if (said.length) {
    let room = LIMIT;
    parts.push(`Conversations\n${said.filter((x) => (room -= x.length) > 0).join("\n\n")}`);
  }
  return parts.length ? parts.join("\n\n") : null;
}

/** For written exchanges: what the past says about this sentence, without being asked. */
export async function related(sentence: string, p: Profile, going: string | null): Promise<string | null> {
  const wanted = stems(sentence);
  if (!wanted.length || sentence.length > 600) return null;
  const talks = (await db.search("talk", wanted, 25)).filter((t) => t.id !== going).sort((a, b) => b.created.localeCompare(a.created));
  const found = passages(sentence, talks, 3).filter((x) => x.score > 0.5);
  if (!found.length) return null;
  return clip(found.map((x) => `${heading(talks[x.talk], p, going)}\n${quote(talks[x.talk], x.from, x.to, p)}`).join("\n\n"), 1500);
}

import "server-only";
import { after } from "next/server";
import { SOURCES, pieces, sumsQuestion, type GooglePoint, type Source } from "@/core/ghealth";
import { healthInBrief, mergeDays, type HealthDays } from "@/core/health";
import { addDays, dayOf, now } from "@/core/time";
import type { Day, Profile } from "@/core/types";
import { db } from "../db";
import { google } from "./api";
import { GoogleError, getLink, has } from "./link";

// Google Health is copied into Delta's own base, day by day: months of charts open at
// once, the history stays, and Google is only asked for what is new.

/** Days of the past that the first visit brings back. */
const FIRST = 90;
/** Days read again each time: a watch may send a night late, or correct it. */
const AGAIN = 7;

export interface HealthState {
  /** The last visit that brought something back. */
  last: string | null;
  /** The last visit, successful or not. */
  tried: string | null;
  trouble: string | null;
  /** Where the owner can put it right. */
  link: string | null;
  /** The link this copy was made with, and whose it is. */
  since: string | null;
  user: string | null;
  /** For each source, the last day that was read. */
  read: Record<string, Day>;
}

const EMPTY: HealthState = { last: null, tried: null, trouble: null, link: null, since: null, user: null, read: {} };

export const healthState = async (): Promise<HealthState> => ({ ...EMPTY, ...((await db.get("state", "sante")) as Partial<HealthState> | null) });

const monthsOf = (from: Day, to: Day) => {
  const months: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addDays(`${m}-01`, 31).slice(0, 7)) months.push(m);
  return months;
};

export async function healthBetween(from: Day, to: Day): Promise<HealthDays> {
  const months = await db.all("health", { ids: monthsOf(from, to) });
  return Object.fromEntries(months.flatMap((m) => Object.entries(m.days)).filter(([day]) => day >= from && day <= to));
}

// ---------- Asking Google ----------

interface Answer {
  dataPoints?: GooglePoint[];
  rollupDataPoints?: GooglePoint[];
  nextPageToken?: string;
}

async function ask(source: Source, from: Day, to: Day): Promise<HealthDays> {
  const path = `users/me/dataTypes/${source.type}/dataPoints`;
  const points: GooglePoint[] = [];
  const turn = async (page: (token?: string) => Promise<Answer>) => {
    let token: string | undefined;
    for (let i = 0; i < 40; i++) {
      const a = await page(token);
      points.push(...(a.rollupDataPoints ?? a.dataPoints ?? []));
      if (!(token = a.nextPageToken)) return;
    }
  };
  if (source.sums) {
    for (const [a, b] of pieces(from, to, source.sums)) {
      await turn((pageToken) => google<Answer>("sante", `${path}:dailyRollUp`, { method: "POST", harmless: true, body: { ...sumsQuestion(a, b), pageToken }, timeout: 15000 }));
    }
  } else {
    // "Reconciled": a phone and a watch that saw the same thing count once.
    await turn((pageToken) => google<Answer>("sante", `${path}:reconcile`, { query: { filter: source.filter!(from, to), pageSize: source.size, pageToken }, timeout: 15000 }));
  }
  return source.read(points);
}

/** What stops everything, whatever the source. */
const GENERAL = new Set(["coupe", "api", "compte", "quota", "absent", "reseau"]);

async function visit(state: HealthState, granted: string[], today: Day): Promise<Partial<HealthState>> {
  const wanted = SOURCES.filter((s) => granted.includes(`googlehealth.${s.box}.readonly`));
  const start = (s: Source) => (state.read[s.type] ? addDays(state.read[s.type] < today ? state.read[s.type] : today, -AGAIN) : addDays(today, 1 - FIRST));
  const answers: { source: Source; from: Day; days: HealthDays }[] = [];
  let trouble: GoogleError | null = null;
  const queue = [...wanted];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let source = queue.shift(); source; source = queue.shift()) {
        const from = start(source);
        try {
          answers.push({ source, from, days: await ask(source, from, today) });
        } catch (e) {
          if (!(e instanceof GoogleError)) throw e;
          console.error("google health", source.type, e.trouble, e.message);
          if (!trouble || GENERAL.has(e.trouble)) trouble = e;
          if (GENERAL.has(e.trouble)) queue.length = 0;
        }
      }
    })
  );
  if (!answers.length) throw trouble ?? new GoogleError("refus", "Google n'a rien donné à lire.");

  // Sources do not all start on the same day: each only speaks for its own period.
  const first = answers.map((a) => a.from).sort()[0];
  let days = await healthBetween(first, today);
  const before = JSON.stringify(days);
  for (const { source, from, days: fresh } of answers) days = mergeDays(days, [{ fields: source.fields, days: fresh }], from, today);
  if (JSON.stringify(days) !== before) await writeDays(days, first, today);
  return { read: { ...state.read, ...Object.fromEntries(answers.map((a) => [a.source.type, today])) }, trouble: null, link: null, last: new Date().toISOString() };
}

async function writeDays(days: HealthDays, from: Day, to: Day): Promise<void> {
  const docs = await db.all("health", { ids: monthsOf(from, to) });
  for (const month of monthsOf(from, to)) {
    const known = docs.find((d) => d.id === month)?.days ?? {};
    const outside = Object.entries(known).filter(([day]) => day < from || day > to);
    const inside = Object.entries(days).filter(([day]) => day.startsWith(month));
    if (outside.length || inside.length || docs.some((d) => d.id === month)) await db.put("health", month, { days: Object.fromEntries([...outside, ...inside].sort(([a], [b]) => a.localeCompare(b))) });
  }
}

/** One visit at a time; one that was cut short does not block the next for long. */
async function alone<T>(work: () => Promise<T>): Promise<T | null> {
  const other = await db.get("mark", "sante");
  if (other && Date.now() - Date.parse(other.created) > 90000) await db.remove("mark", "sante");
  if (!(await db.claim("mark", "sante", {}))) return null;
  try {
    return await work();
  } finally {
    await db.remove("mark", "sante");
  }
}

/** Brings the copy up to date, unless the last visit is recent enough (in minutes). */
export async function syncHealth(profile: Profile, unless = 0): Promise<HealthState> {
  const [link, known] = await Promise.all([getLink(), healthState()]);
  if (!has(link, "sante")) return known;
  // Linked again: perhaps with another account.
  const renewed = known.since !== link.since;
  if (!renewed && known.tried && Date.now() - Date.parse(known.tried) < unless * 60000) return known;
  const done = await alone(async () => {
    let state = known;
    const keep = async (change: Partial<HealthState>) => {
      state = { ...state, ...change, tried: new Date().toISOString() };
      await db.put("state", "sante", { ...state });
      return state;
    };
    try {
      if (renewed) {
        const { healthUserId } = await google<{ healthUserId?: string }>("sante", "users/me/identity");
        const other = Boolean(state.user && healthUserId && state.user !== healthUserId);
        // Someone else's nights do not belong in the same history.
        if (other) await forget();
        state = { ...state, ...(other ? { read: {}, last: null } : {}), user: healthUserId ?? state.user, since: link.since };
      }
      return await keep(await visit(state, link.granted, dayOf(now(profile.city.tz))));
    } catch (e) {
      if (!(e instanceof GoogleError)) throw e;
      return keep({ trouble: e.message, link: e.link });
    }
  });
  return done ?? healthState();
}

/** The same, once the page has been sent: nobody waits. */
export function syncHealthLater(profile: Profile, unless: number): void {
  after(() => syncHealth(profile, unless).catch((e) => console.error("google health", e)));
}

const forget = async () => void (await db.remove("health", ...(await db.all("health", { omit: ["days"] })).map((m) => m.id)));

export async function eraseHealth(): Promise<void> {
  await forget();
  await db.remove("state", "sante");
}

/** For the start of a conversation. Null when there is nothing to say, or when the owner prefers silence. */
export async function healthForDelta(profile: Profile): Promise<string | null> {
  if (!profile.health) return null;
  const today = dayOf(now(profile.city.tz));
  return healthInBrief(await healthBetween(addDays(today, -35), today), today) || null;
}

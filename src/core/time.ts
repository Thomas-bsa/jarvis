import { list } from "./text";
import type { AgendaEvent, Cadence, Day, Local, Occurrence, Repeat } from "./types";

// Calendar arithmetic on local strings, so nothing depends on the server's clock zone.

const DAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const MONTHS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

const formats = new Map<string, Intl.DateTimeFormat>();
function format(tz: string): Intl.DateTimeFormat {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formats.set(tz, f);
  }
  return f;
}

export function toLocal(date: Date, tz: string): Local {
  const p: Record<string, string> = {};
  for (const { type, value } of format(tz).formatToParts(date)) p[type] = value;
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

const asUtc = (local: Local) => Date.parse(`${local}:00Z`);

/** The real instant of a local time. A time skipped by summer time slides forward. */
export function toDate(local: Local, tz: string): Date {
  const wanted = asUtc(local);
  let t = wanted;
  for (let i = 0; i < 2; i++) t += wanted - asUtc(toLocal(new Date(t), tz));
  return new Date(t);
}

export const now = (tz: string): Local => toLocal(new Date(), tz);
export const dayOf = (local: Local): Day => local.slice(0, 10);
export const hourOf = (local: Local): string => local.slice(11, 16);

export function addDays(day: Day, n: number): Day {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

export function addMinutes(local: Local, n: number): Local {
  return new Date(asUtc(local) + n * 60000).toISOString().slice(0, 16);
}

/** 1 = Monday … 7 = Sunday. */
export function weekday(day: Day): number {
  return ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

export const daysBetween = (a: Day, b: Day) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

export const minutesBetween = (a: Local, b: Local) => Math.round((asUtc(b) - asUtc(a)) / 60000);

export const weekdayName = (day: Day) => DAYS[weekday(day) - 1];

/** "jeudi 24 décembre" (with the year only when it differs from today's). */
export function longDay(day: Day, today?: Day): string {
  const [y, m, d] = day.split("-").map(Number);
  const year = today && today.slice(0, 4) !== day.slice(0, 4) ? ` ${y}` : "";
  return `${weekdayName(day)} ${d === 1 ? "1er" : d} ${MONTHS[m - 1]}${year}`;
}

export function nearDay(day: Day, today: Day): string {
  const n = daysBetween(today, day);
  if (n === 0) return "aujourd'hui";
  if (n === 1) return "demain";
  if (n === 2) return "après-demain";
  if (n === -1) return "hier";
  return longDay(day, today);
}

/** "il y a 3 minutes", "hier à 18 h 05": when something was said. */
export function ago(then: Local, current: Local): string {
  const m = minutesBetween(then, current);
  if (m < 2) return "à l'instant";
  if (m < 60) return `il y a ${m} minutes`;
  return `${nearDay(dayOf(then), dayOf(current))} à ${clock(hourOf(then))}`;
}

/** "8 h", "17 h 30": how a French speaker writes a time. */
export function clock(hm: string): string {
  const [h, m] = hm.split(":").map(Number);
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

export function duration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h >= 48) return `${Math.round(h / 24)} jours`;
  return m % 60 ? `${h} h ${String(m % 60).padStart(2, "0")}` : `${h} h`;
}

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2})(?::|h)(\d{2})?)?/;

/** Accepts what a model may write for a date and time; null when it makes no sense. */
export function parseLocal(value: unknown, defaultHour = "00:00"): Local | null {
  const m = typeof value === "string" ? LOCAL.exec(value.trim()) : null;
  if (!m) return null;
  const hour = m[4] === undefined ? defaultHour : `${m[4].padStart(2, "0")}:${m[5] ?? "00"}`;
  const local = `${m[1]}-${m[2]}-${m[3]}T${hour}`;
  const t = asUtc(local);
  // 31 February rolls over to March: refuse it rather than guess.
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 16) !== local ? null : local;
}

export function parseHour(value: unknown): string | null {
  const m = typeof value === "string" ? /^\s*(\d{1,2})\s*(?::|h|H)?\s*(\d{2})?/.exec(value) : null;
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  return h > 23 || min > 59 ? null : `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

// ---------- Series ----------

export function fallsOn(first: Day, repeat: Repeat, day: Day): boolean {
  if (day < first) return false;
  if (day === first) return true;
  switch (repeat) {
    case "jour":
      return true;
    case "ouvres":
      return weekday(day) <= 5;
    case "semaine":
      return weekday(day) === weekday(first);
    case "mois":
      return day.slice(8) === first.slice(8);
    case "an":
      return day.slice(5) === first.slice(5);
    default:
      return false;
  }
}

/** The next moment a repeated reminder is due, strictly after `after`. */
export function nextTime(at: Local, repeat: Repeat, after: Local): Local | null {
  if (repeat === "jamais") return null;
  let day = dayOf(at) > dayOf(after) ? dayOf(at) : dayOf(after);
  for (let i = 0; i < 800; i++, day = addDays(day, 1)) {
    const candidate = `${day}T${hourOf(at)}`;
    if (candidate > after && fallsOn(dayOf(at), repeat, day)) return candidate;
  }
  return null;
}

/** The last day something fills. Ending at midnight does not touch the next day. */
export function lastDay(o: { start: Local; end: Local | null }): Day {
  const first = dayOf(o.start);
  const last = o.end ? dayOf(addMinutes(o.end, -1)) : first;
  return last > first ? last : first;
}
export const covers = (o: { start: Local; end: Local | null }, day: Day) => dayOf(o.start) <= day && lastDay(o) >= day;

/** Where an event comes from, when that says something: another calendar than the main one. */
export const originOf = (o: Occurrence): string | null => (o.google?.main ? null : o.calendar);

/** An agenda that could not be read is not an empty one: "Google Agenda ne répond pas pour le moment". */
export const noAnswer = (silent: string[]) => `${list(silent)} ${silent.length > 1 ? "ne répondent" : "ne répond"} pas pour le moment`;

/** Every appearance of the events between two days, included, in order. */
export function occurrences(events: (AgendaEvent & { id: string })[], from: Day, to: Day): Occurrence[] {
  const out: Occurrence[] = [];
  for (const e of events) {
    const first = dayOf(e.start);
    const length = e.end ? minutesBetween(e.start, e.end) : null;
    const base = {
      id: e.id,
      title: e.title,
      allDay: e.allDay,
      place: e.place,
      repeat: e.repeat,
      calendar: null,
    };
    if (e.repeat === "jamais") {
      if (first <= to && lastDay(e) >= from) out.push({ ...base, start: e.start, end: e.end });
      continue;
    }
    for (let day = from; day <= to; day = addDays(day, 1)) {
      if (!fallsOn(first, e.repeat, day) || e.except.includes(day)) continue;
      const start = `${day}T${hourOf(e.start)}`;
      out.push({ ...base, start, end: length === null ? null : addMinutes(start, length) });
    }
  }
  return sortOccurrences(out);
}

export const sortOccurrences = (list: Occurrence[]) =>
  list.sort((a, b) => a.start.localeCompare(b.start) || Number(b.allDay) - Number(a.allDay) || a.title.localeCompare(b.title));

export const REPEAT_WORDS: Record<Cadence, string> = {
  jamais: "",
  jour: "tous les jours",
  ouvres: "du lundi au vendredi",
  semaine: "chaque semaine",
  mois: "chaque mois",
  an: "chaque année",
  autre: "se répète",
};

export function daysWords(days: number[]): string {
  const d = [...new Set(days)].sort((a, b) => a - b);
  if (d.length === 7 || !d.length) return "tous les jours";
  if (d.join() === "1,2,3,4,5") return "du lundi au vendredi";
  if (d.join() === "6,7") return "le week-end";
  return `le ${d.map((n) => DAYS[n - 1]).join(", ").replace(/, ([^,]+)$/, " et $1")}`;
}

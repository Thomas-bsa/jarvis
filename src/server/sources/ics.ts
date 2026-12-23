import "server-only";
import { addDays, sortOccurrences, toLocal } from "@/core/time";
import type { Calendar, Day, Occurrence } from "@/core/types";
import { cached } from "../db";
import { parseCalendar } from "./ics-parse";
import { read } from "./web";

// Linked calendars: Google, iCloud, Outlook, a school timetable… anything that gives a
// private iCalendar address. Delta reads them, and never writes to them.

export function calendarUrl(raw: string): string | null {
  const text = raw.trim().replace(/^webcals?:\/\//i, "https://");
  try {
    const url = new URL(text);
    return /^https?:$/.test(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

async function fetchCalendar(url: string): Promise<string> {
  const text = await (await read(url, "text/calendar, text/plain, */*", 10000)).text();
  if (!text.includes("BEGIN:VCALENDAR")) throw new Error("Cette adresse ne donne pas un agenda (fichier .ics).");
  return text;
}

/** Counts what an address holds, to check it when it is added. */
export async function tryCalendar(url: string, tz: string): Promise<number> {
  const today = toLocal(new Date(), tz).slice(0, 10);
  return parseCalendar(await fetchCalendar(url), "essai", "", addDays(today, -30), addDays(today, 365), tz).length;
}

export async function calendarOccurrences(cal: Calendar & { id: string }, from: Day, to: Day, tz: string): Promise<Occurrence[]> {
  const today = toLocal(new Date(), tz).slice(0, 10);
  const [first, last] = [addDays(today, -14), addDays(today, 70)];
  const load = async (a: Day, b: Day) => parseCalendar(await fetchCalendar(cal.url), cal.id, cal.name, a, b, tz);
  // Most questions are about the weeks around today: those are kept for ten minutes.
  const list =
    from >= first && to <= last ? await cached(`ics:${cal.id}:${tz}:${today}`, 10 * 60, () => load(first, last), 24 * 3600) : await load(from, to);
  return sortOccurrences(list.filter((o) => o.start.slice(0, 10) <= to && (o.end ?? o.start).slice(0, 10) >= from));
}

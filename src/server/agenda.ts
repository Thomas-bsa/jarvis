import "server-only";
import { createHash } from "node:crypto";
import { calendarInAddress, type EventChange } from "@/core/gcal";
import { stems } from "@/core/recall";
import { fold } from "@/core/text";
import { addDays, addMinutes, clock, covers, dayOf, daysBetween, hourOf, longDay, minutesBetween, nearDay, nextTime, now, occurrences, originOf, sortOccurrences } from "@/core/time";
import type { AgendaEvent, Calendar, Day, EventDraft, Local, Occurrence, Profile, Repeat } from "@/core/types";
import { db, type Doc } from "./db";
import { addEvent, calendarList, deleteEvent, eventId, googleEvents, isShown, openEvent, patchEvent, patchSeries, searchEvents, targetOf } from "./google/calendar";
import { GoogleError, completeLink, getLink, has, type GoogleLink } from "./google/link";
import { within } from "./later";
import { calendarOccurrences } from "./sources/ics";

// One agenda made of three: Delta's own events, Google Agenda (read and written), and the
// calendars that Delta can only read.

/** A Google calendar already read directly does not need its iCal copy. */
async function withoutTwins(calendars: Doc<"calendar">[], link: GoogleLink): Promise<Doc<"calendar">[]> {
  if (!calendars.some((c) => calendarInAddress(c.url))) return calendars;
  const list = await calendarList(link).catch(() => []);
  const read = new Set(list.filter((c) => isShown(c, link)).map((c) => c.id));
  return calendars.filter((c) => !isTwin(c, read));
}
export function isTwin(c: Calendar, read: Set<string>): boolean {
  const id = calendarInAddress(c.url);
  return Boolean(id && (read.has(id) || (read.has("primary") && !id.endsWith("calendar.google.com"))));
}

/** What a page or a first word may wait for a calendar never read before. It lands in the cache meanwhile, for the next look. */
export const SOON = 3000;

/** The agenda of some days, and the calendars that did not answer within `patience`. */
export async function agendaBetween(from: Day, to: Day, profile: Profile, patience = 10000): Promise<{ items: Occurrence[]; silent: string[] }> {
  const deadline = Date.now() + patience;
  const inTime = <T>(work: Promise<T>, instead: T) => within(Math.max(0, deadline - Date.now()), work, instead);
  const tz = profile.city.tz;
  const { event, calendar, state } = await db.several("event", "calendar", "state");
  const link = completeLink(state.find((s) => s.id === "google"));
  const on = has(link, "agenda");
  const failed = (name: string) => ({ items: [] as Occurrence[], silent: [name] });
  const read = await Promise.all([
    ...(on
      ? [
          inTime(
            googleEvents(link, from, to, tz).catch((e: Error) => {
              console.error("google agenda", e.message);
              return failed("Google Agenda");
            }),
            failed("Google Agenda")
          ),
        ]
      : []),
    ...(on ? await inTime(withoutTwins(calendar, link), calendar) : calendar).map((c) =>
      inTime(
        calendarOccurrences(c, from, to, tz).then(
          (items) => ({ items, silent: [] as string[] }),
          () => failed(c.name)
        ),
        failed(c.name)
      )
    ),
  ]);
  return { items: sortOccurrences([...occurrences(event, from, to), ...read.flatMap((r) => r.items)]), silent: read.flatMap((r) => r.silent) };
}

/** Countdowns are left out unless asked for: they already show on screen. */
export async function remindersBetween(from: Local, to: Local, timers = false) {
  const out: { id: string; text: string; at: Local; repeat: Repeat }[] = [];
  for (const r of await db.all("reminder")) {
    if ((r.sent && r.repeat === "jamais") || (r.timer && !timers)) continue;
    for (let at: Local | null = r.at; at && at <= to; at = nextTime(r.at, r.repeat, at)) {
      if (at >= from) out.push({ id: r.id, text: r.text, at, repeat: r.repeat });
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

// ---------- In words ----------

export const sayHours = (o: { start: Local; end: Local | null; allDay: boolean }) =>
  o.allDay ? "toute la journée" : o.end ? `${clock(hourOf(o.start))} à ${clock(hourOf(o.end))}` : clock(hourOf(o.start));

export const sayOccurrence = (o: Occurrence) => `${sayHours(o)} : ${o.title}${o.place ? ` (${o.place})` : ""}${originOf(o) ? ` [${originOf(o)}]` : ""}`;

/** The agenda in words, day by day. */
export function sayAgenda(items: Occurrence[], from: Day, to: Day, today: Day): string {
  const lines: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const here = items.filter((o) => covers(o, day));
    if (here.length) lines.push(`${nearDay(day, today)}${daysBetween(today, day) < 3 ? ` (${longDay(day)})` : ""} — ${here.map(sayOccurrence).join(" ; ")}`);
  }
  return lines.join("\n");
}

// ---------- Looking further than a few weeks ----------

export interface Match {
  o: Occurrence;
  notes: string;
  guests: string[];
}

const FAR = 400;

/** Everything that answers to some words, over the year to come or the year gone by, nearest first. */
export async function searchAgenda(wanted: string, past: boolean, profile: Profile): Promise<Match[]> {
  const tz = profile.city.tz;
  const today = dayOf(now(tz));
  const [from, to] = past ? [addDays(today, -FAR), addDays(today, -1)] : [today, addDays(today, FAR)];
  const words = stems(wanted);
  const [events, link] = await Promise.all([db.all("event"), getLink()]);
  const own = occurrences(events, from, to).map((o) => ({ o, notes: events.find((e) => e.id === o.id)!.notes, guests: [] as string[] }));
  // Google looks for whole words, so it is given them as they were said, the longest first.
  const said = [...new Set(wanted.split(/[^\p{L}\p{N}]+/u).filter((w) => words.some((s) => fold(w).startsWith(s))))].sort((a, b) => b.length - a.length).slice(0, 2);
  const google = has(link, "agenda") && said.length ? await searchEvents(link, said, from, to, tz) : [];
  const score = (m: Match) => {
    const text = fold(`${m.o.title} ${m.o.place} ${m.notes} ${m.guests.join(" ")}`);
    return words.filter((w) => text.includes(w)).length;
  };
  return [...own, ...google]
    .map((m) => ({ m, s: score(m) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || (past ? b.m.o.start.localeCompare(a.m.o.start) : a.m.o.start.localeCompare(b.m.o.start)))
    .map((x) => x.m);
}

// ---------- Changing it ----------

type NewEvent = EventDraft & { repeat: Repeat };

/** Writes an event where it belongs: Google Agenda when it is linked, or else Delta's own agenda. */
export async function createEvent(e: NewEvent, profile: Profile, where = ""): Promise<Occurrence> {
  const link = await getLink();
  if (where === "delta" || !has(link, "agenda")) return keepHere(e);
  const list = await calendarList(link);
  if (where) {
    const chosen = list.find((c) => c.id === where && c.writable);
    if (!chosen) throw new GoogleError("refus", "Delta ne peut pas écrire dans cet agenda.");
    return addEvent(chosen, e, profile.city.tz);
  }
  const target = targetOf(list, link);
  return target ? addEvent(target, e, profile.city.tz) : keepHere(e);
}

/** In Delta's own agenda. */
export async function keepHere(e: NewEvent): Promise<Occurrence> {
  const event: AgendaEvent = { ...e, except: [] };
  const id = await db.add("event", event);
  return occurrences([{ ...event, id }], dayOf(e.start), dayOf(e.start))[0];
}

/** An event with its details, as it is that day, and as a series when it is one. */
export interface Whole {
  one: EventDraft;
  series: EventDraft | null;
  guests: string[];
}

export async function readWhole(o: Occurrence, profile: Profile): Promise<Whole | null> {
  if (o.google) {
    const sheet = await openEvent(o.google.calendar, o.google.event, profile.city.tz);
    return { one: sheet.one, series: sheet.series, guests: sheet.guests.map((g) => g.name) };
  }
  const event = await db.get("event", o.id);
  if (!event) return null;
  const { title, allDay, place, notes, repeat } = event;
  return {
    one: { title, start: o.start, end: o.end, allDay, place, notes, repeat },
    series: repeat === "jamais" ? null : { title, start: event.start, end: event.end, allDay, place, notes, repeat },
    guests: [],
  };
}

interface Reach {
  /** The whole series, and not only that day. */
  all: boolean;
  notify?: boolean;
}

/** Changes that day, or shifts the whole series by the same amount. Dates are those of `o`. */
export async function moveEvent(o: Occurrence, { one, series }: Whole, change: Partial<Omit<EventDraft, "repeat">>, { all, notify }: Reach, profile: Profile): Promise<EventDraft> {
  const tz = profile.city.tz;
  const allDay = change.allDay ?? one.allDay;
  const start = change.start ?? one.start;
  const length = one.end && allDay === one.allDay ? minutesBetween(one.start, one.end) : null;
  const end = change.end !== undefined ? change.end : length !== null ? addMinutes(start, length) : allDay ? null : addMinutes(start, 60);
  const moved = change.start !== undefined || change.end !== undefined || allDay !== one.allDay;
  const update: EventChange = { ...change };
  if (moved) {
    const first = all && series ? addMinutes(series.start, minutesBetween(one.start, start)) : start;
    Object.assign(update, { start: first, end: end && addMinutes(first, minutesBetween(start, end)), allDay });
  }
  if (!o.google) await changeOwn(o, update, all);
  else if (all && o.google.series) await patchSeries(o.google.calendar, o.google.series, update, tz, notify);
  else await patchEvent(o.google.calendar, o.google.event, update, tz, notify);
  return { ...one, ...change, start, end, allDay };
}

async function changeOwn(o: Occurrence, change: EventChange, all: boolean): Promise<void> {
  const event = await db.get("event", o.id);
  if (!event) return;
  const { title, place, notes, start, end, allDay } = { ...event, ...change };
  const next = { title, place, notes, start, end, allDay };
  if (event.repeat === "jamais" || all) {
    await db.patch("event", o.id, next);
    return;
  }
  // One day of a series leaves it, and lives on its own.
  await db.patch("event", o.id, { except: [...event.except, dayOf(o.start)] });
  await db.add("event", { ...next, ...(change.start === undefined ? { start: o.start, end: o.end } : {}), repeat: "jamais", except: [] });
}

export async function dropEvent(o: Occurrence, { all, notify }: Reach): Promise<void> {
  if (o.google) return deleteEvent(o.google.calendar, (all && o.google.series) || o.google.event, notify);
  const event = await db.get("event", o.id);
  if (!event) return;
  if (event.repeat !== "jamais" && !all) await db.patch("event", o.id, { except: [...event.except, dayOf(o.start)] });
  else await db.remove("event", o.id);
}

/** Moves Delta's own events into Google Agenda. None is removed before Google has it. */
export async function sendToGoogle(profile: Profile): Promise<{ sent: number; left: number }> {
  const link = await getLink();
  const list = await calendarList(link);
  const target = targetOf(list, { ...link, target: link.target === "delta" ? "" : link.target });
  const events = await db.all("event");
  if (!target) return { sent: 0, left: events.length };
  let sent = 0;
  for (let i = 0; i < events.length; i += 4) {
    const done = await Promise.allSettled(
      events.slice(i, i + 4).map(async ({ id, title, start, end, allDay, place, notes, repeat, except }) => {
        // The same event always gets the same name: sent twice, it is still one event.
        const name = eventId(createHash("sha256").update(id).digest().subarray(0, 16));
        await addEvent(target, { title, start, end, allDay, place, notes, repeat, except }, profile.city.tz, name);
        await db.remove("event", id);
      })
    );
    sent += done.filter((d) => d.status === "fulfilled").length;
    const failed = done.find((d) => d.status === "rejected");
    if (failed) {
      console.error("google send", failed.reason);
      if (!sent) throw failed.reason;
      break;
    }
  }
  return { sent, left: events.length - sent };
}

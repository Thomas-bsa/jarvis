import "server-only";
import { randomBytes } from "node:crypto";
import { changedEvent, draftOf, isEditable, movedRules, newEvent, readEvent, type EventChange, type GoogleCalendar, type GoogleEvent } from "@/core/gcal";
import { clip, plain } from "@/core/text";
import { addDays, dayOf, lastDay, sortOccurrences, toDate } from "@/core/time";
import type { Day, EventDraft, Occurrence, Repeat } from "@/core/types";
import { cached } from "../db";
import { google } from "./api";
import { GoogleError, changeLink, getLink, type GoogleLink } from "./link";

// Google Agenda, both ways: Delta reads it when it needs it (what was read half a minute
// ago is still good), and writes in it directly. There is no copy to keep in step.

interface Page<T> {
  items?: T[];
  nextPageToken?: string;
}

async function every<T>(path: string, query: Record<string, string | number | boolean | undefined>): Promise<T[]> {
  const out: T[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < 12; i++) {
    const page = await google<Page<T>>("agenda", path, { query: { ...query, pageToken } });
    out.push(...(page.items ?? []));
    if (!(pageToken = page.nextPageToken)) break;
  }
  return out;
}

// ---------- Which calendars ----------

interface Entry {
  id: string;
  summary?: string;
  summaryOverride?: string;
  primary?: boolean;
  selected?: boolean;
  accessRole?: string;
  deleted?: boolean;
}

const NAME = "Google Agenda";

export async function calendarList(link: GoogleLink): Promise<GoogleCalendar[]> {
  // The list was not allowed: the main calendar can still be reached by its nickname.
  if (!link.granted.includes("calendar.calendarlist.readonly")) return [{ id: "primary", name: NAME, main: true, writable: true, shown: true }];
  return cached(
    `gcal:${link.since}:liste`,
    300,
    async () =>
      (await every<Entry>("users/me/calendarList", { maxResults: 250 }))
        .filter((c) => !c.deleted)
        .map((c) => {
          const name = (c.summaryOverride ?? c.summary ?? "").trim();
          return {
            id: c.id,
            // The main calendar is usually named after the account's address.
            name: !name || (c.primary && name.includes("@")) ? NAME : clip(name, 60),
            main: Boolean(c.primary),
            writable: /^(owner|writer)/.test(c.accessRole ?? ""),
            shown: Boolean(c.primary || c.selected),
          };
        })
        .sort((a, b) => Number(b.main) - Number(a.main) || Number(b.writable) - Number(a.writable) || a.name.localeCompare(b.name, "fr")),
    24 * 3600
  );
}

export const isShown = (c: GoogleCalendar, link: GoogleLink) => link.choice[c.id] ?? c.shown;

/** Where a new event goes when nothing else is said. Null: in Delta's own agenda. */
export function targetOf(list: GoogleCalendar[], link: GoogleLink): GoogleCalendar | null {
  if (link.target === "delta") return null;
  return list.find((c) => c.id === link.target && c.writable) ?? list.find((c) => c.main) ?? null;
}

// ---------- Reading ----------

export interface Reading {
  items: Occurrence[];
  /** Calendars that could not be read. */
  silent: string[];
}

const LIST = { singleEvents: true, orderBy: "startTime", maxAttendees: 1 } as const;

const bounds = (from: Day, to: Day, tz: string) => ({
  timeMin: toDate(`${from}T00:00`, tz).toISOString(),
  timeMax: toDate(`${addDays(to, 1)}T00:00`, tz).toISOString(),
  timeZone: tz,
});

/** A meeting that sits in two of the owner's calendars is one meeting. */
function merge(found: { e: GoogleEvent; o: Occurrence }[]): Occurrence[] {
  const best = new Map<string, Occurrence>();
  for (const { e, o } of found) {
    const key = `${e.iCalUID ?? e.id}:${o.start}`;
    const before = best.get(key);
    if (!before || Number(o.google!.editable) > Number(before.google!.editable)) best.set(key, o);
  }
  return [...best.values()];
}

/** Straight from Google, whatever was read before. */
export async function readRange(link: GoogleLink, from: Day, to: Day, tz: string): Promise<Reading> {
  const list = (await calendarList(link)).filter((c) => isShown(c, link));
  const silent: string[] = [];
  let trouble: unknown;
  const found = await Promise.all(
    list.map(async (c) => {
      try {
        const events = await every<GoogleEvent>(`calendars/${encodeURIComponent(c.id)}/events`, { ...LIST, ...bounds(from, to, tz), maxResults: 2500 });
        return events.flatMap((e) => {
          const o = readEvent(e, c, tz);
          return o ? [{ e, o }] : [];
        });
      } catch (e) {
        trouble = e;
        silent.push(c.name);
        return [];
      }
    })
  );
  // Nothing at all came back: what was read before is better than an empty day.
  if (list.length && silent.length === list.length) throw trouble;
  return { items: merge(found.flat()), silent };
}

/** Months are kept whole: a day, a week or a season then cost almost nothing. */
export async function googleEvents(link: GoogleLink, from: Day, to: Day, tz: string): Promise<Reading> {
  const months: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addDays(`${m}-01`, 31).slice(0, 7)) months.push(m);
  const read = await Promise.all(
    months.map((m) =>
      cached(`gcal:${link.rev}:${tz}:${m}`, 30, () => readRange(link, `${m}-01`, addDays(`${addDays(`${m}-01`, 31).slice(0, 7)}-01`, -1), tz), 24 * 3600)
    )
  );
  const items = new Map<string, Occurrence>();
  for (const o of read.flatMap((r) => r.items)) if (dayOf(o.start) <= to && lastDay(o) >= from) items.set(`${o.google!.calendar} ${o.id}`, o);
  return { items: sortOccurrences([...items.values()]), silent: [...new Set(read.flatMap((r) => r.silent))] };
}

export interface Detailed {
  o: Occurrence;
  notes: string;
  guests: string[];
}

/** Asks Google to look for a word, over a long period. */
export async function searchEvents(link: GoogleLink, words: string[], from: Day, to: Day, tz: string): Promise<Detailed[]> {
  const list = (await calendarList(link)).filter((c) => isShown(c, link));
  const found = await Promise.all(
    list.flatMap((c) =>
      words.map(async (q) => {
        const page = await google<Page<GoogleEvent>>("agenda", `calendars/${encodeURIComponent(c.id)}/events`, {
          query: { singleEvents: true, orderBy: "startTime", ...bounds(from, to, tz), maxResults: 250, q },
        });
        return (page.items ?? []).flatMap((e) => {
          const o = readEvent(e, c, tz);
          return o ? [{ o, notes: plain(e.description ?? ""), guests: guestsOf(e).map((g) => g.name) }] : [];
        });
      })
    )
  );
  return [...new Map(found.flat().map((x) => [`${x.o.google!.calendar} ${x.o.id}`, x])).values()];
}

// ---------- One event, whole ----------

const ANSWERS: Record<string, string> = { accepted: "vient", declined: "ne vient pas", tentative: "peut-être" };

export interface Guest {
  name: string;
  answer: string;
}

const guestsOf = (e: GoogleEvent): Guest[] =>
  (e.attendees ?? [])
    .filter((a) => !a.self && !a.resource)
    .map((a) => ({ name: a.displayName || a.email || "Quelqu'un", answer: ANSWERS[a.responseStatus ?? ""] ?? "n'a pas répondu" }));

export interface EventSheet {
  /** That day alone. */
  one: EventDraft;
  /** The whole series, when it repeats. */
  series: EventDraft | null;
  calendar: string;
  editable: boolean;
  organizer: string | null;
  guests: Guest[];
  call: string | null;
  link: string | null;
}

const path = (calendar: string, event: string) => `calendars/${encodeURIComponent(calendar)}/events/${encodeURIComponent(event)}`;

export async function openEvent(calendar: string, event: string, tz: string): Promise<EventSheet> {
  const link = await getLink();
  const [e, list] = await Promise.all([google<GoogleEvent>("agenda", path(calendar, event)), calendarList(link)]);
  const master = e.recurringEventId ? await google<GoogleEvent>("agenda", path(calendar, e.recurringEventId)) : null;
  const one = draftOf(e, tz);
  if (!one) throw new GoogleError("refus", "Google ne dit pas quand a lieu ce rendez-vous.");
  const home = list.find((c) => c.id === calendar);
  return {
    one,
    series: master ? draftOf(master, tz) : null,
    calendar: home?.name ?? NAME,
    editable: isEditable(e, home?.writable ?? false),
    organizer: e.organizer?.self ? null : (e.organizer?.displayName ?? e.organizer?.email ?? null),
    guests: guestsOf(e),
    call: e.hangoutLink ?? null,
    link: e.htmlLink ?? null,
  };
}

// ---------- Writing ----------

/** What was read before is no longer true. */
const touched = () => changeLink({ rev: Date.now() });

/** Guests get an email only when the owner wants it. */
const mail = (notify: boolean) => ({ sendUpdates: notify ? "all" : "none" });

/** Google accepts names made of a to v and digits. One chosen here cannot be written twice. */
export const eventId = (from: Buffer = randomBytes(16)) => `delta${from.toString("hex")}`;

export async function addEvent(calendar: GoogleCalendar, e: EventDraft & { repeat: Repeat; except?: Day[] }, tz: string, id = eventId()): Promise<Occurrence> {
  const created = await google<GoogleEvent>("agenda", `calendars/${encodeURIComponent(calendar.id)}/events`, {
    method: "POST",
    query: mail(false),
    body: { id, ...newEvent(e, tz) },
  }).catch((error: unknown) => {
    // Already there: an earlier try went through without our knowing.
    if (error instanceof GoogleError && error.status === 409) return google<GoogleEvent>("agenda", path(calendar.id, id));
    throw error;
  });
  await touched();
  return readEvent(created, calendar, tz)!;
}

/** A whole series, given by the new dates of its first day. */
export async function patchSeries(calendar: string, series: string, change: EventChange, tz: string, notify = false): Promise<void> {
  const master = await google<GoogleEvent>("agenda", path(calendar, series));
  const before = draftOf(master, tz);
  if (!before || change.start === undefined || change.repeat !== undefined) return patchEvent(calendar, series, change, tz, notify);
  const rules = movedRules(master.recurrence ?? [], before.start, change.start);
  if (!rules) throw new GoogleError("refus", "Cette série suit une règle particulière : pour la changer de jour, passe par Google Agenda.");
  await patchEvent(calendar, series, { ...change, ...(rules === master.recurrence ? {} : { rules }) }, tz, notify);
}

export async function patchEvent(calendar: string, event: string, change: EventChange, tz: string, notify = false): Promise<void> {
  const body = changedEvent(change, tz);
  if (!Object.keys(body).length) return;
  await google("agenda", path(calendar, event), { method: "PATCH", query: mail(notify), body });
  await touched();
}

export async function deleteEvent(calendar: string, event: string, notify = false): Promise<void> {
  await google("agenda", path(calendar, event), { method: "DELETE", query: mail(notify) }).catch((e: unknown) => {
    // Deleted elsewhere in the meantime: that was the point.
    if (!(e instanceof GoogleError && e.status === 410)) throw e;
  });
  await touched();
}

import { plain } from "./text";
import { addDays, addMinutes, dayOf, hourOf, minutesBetween, toLocal, weekday } from "./time";
import type { Cadence, Day, EventDraft, Local, Occurrence, Repeat } from "./types";

// Between the way Google Agenda writes an appointment and the way Delta does.

interface Moment {
  date?: string | null;
  dateTime?: string | null;
  timeZone?: string | null;
}

export interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  hangoutLink?: string;
  start?: Moment;
  end?: Moment;
  recurrence?: string[];
  recurringEventId?: string;
  eventType?: string;
  iCalUID?: string;
  locked?: boolean;
  guestsCanModify?: boolean;
  organizer?: { email?: string; displayName?: string; self?: boolean };
  attendees?: { email?: string; displayName?: string; self?: boolean; resource?: boolean; responseStatus?: string }[];
}

export interface GoogleCalendar {
  id: string;
  name: string;
  /** The account's own calendar. */
  main: boolean;
  /** May Delta write in it? */
  writable: boolean;
  /** Is it ticked in Google Agenda? */
  shown: boolean;
}

/** In the owner's time zone. The end of a whole-day event is the morning after. */
function times(e: GoogleEvent, tz: string): Pick<EventDraft, "start" | "end" | "allDay"> | null {
  const from = e.start;
  const to = e.end ?? from;
  if (from?.date) {
    const last = to?.date ? addDays(to.date, -1) : from.date;
    return { start: `${from.date}T00:00`, end: last > from.date ? `${last}T23:59` : null, allDay: true };
  }
  if (!from?.dateTime) return null;
  const start = toLocal(new Date(from.dateTime), tz);
  const end = to?.dateTime ? toLocal(new Date(to.dateTime), tz) : null;
  return { start, end: end && end > start ? end : null, allDay: false };
}

/** Appointments whose hour and title belong to the owner of the calendar. */
const ORDINARY = ["default", "focusTime", "outOfOffice"];

export const isEditable = (e: GoogleEvent, writable: boolean): boolean =>
  writable && !e.locked && ORDINARY.includes(e.eventType ?? "default") && (!e.organizer?.email || Boolean(e.organizer.self || e.guestsCanModify));

/** Null for what has no place in the day: cancelled, declined, or "I work from home". */
export function readEvent(e: GoogleEvent, calendar: GoogleCalendar, tz: string): Occurrence | null {
  if (e.status === "cancelled" || e.eventType === "workingLocation") return null;
  if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) return null;
  const when = times(e, tz);
  if (!when) return null;
  return {
    id: e.id,
    title: e.summary?.trim() || "Créneau pris",
    ...when,
    place: (e.location ?? "").replace(/\s+/g, " ").trim(),
    repeat: e.recurringEventId || e.recurrence?.length ? "autre" : "jamais",
    calendar: calendar.name,
    google: { calendar: calendar.id, event: e.id, series: e.recurringEventId ?? null, editable: isEditable(e, calendar.writable), main: calendar.main },
  };
}

export function draftOf(e: GoogleEvent, tz: string): EventDraft | null {
  const when = times(e, tz);
  if (!when) return null;
  return {
    title: e.summary?.trim() ?? "",
    ...when,
    place: (e.location ?? "").trim(),
    notes: plain(e.description ?? ""),
    repeat: e.recurrence?.length ? repeatOf(e.recurrence, dayOf(when.start)) : e.recurringEventId ? "autre" : "jamais",
  };
}

// ---------- Series ----------

const DAY = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

const RULES: Record<Repeat, string[]> = {
  jamais: [],
  jour: ["RRULE:FREQ=DAILY"],
  ouvres: ["RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"],
  semaine: ["RRULE:FREQ=WEEKLY"],
  mois: ["RRULE:FREQ=MONTHLY"],
  an: ["RRULE:FREQ=YEARLY"],
};

/** Days taken out of a series travel with it. */
export function recurrence(repeat: Repeat, except: Day[] = [], at: Pick<EventDraft, "start" | "allDay"> | null = null, tz = ""): string[] {
  if (!except.length || repeat === "jamais" || !at) return RULES[repeat];
  const bare = (d: Day) => d.replaceAll("-", "");
  const out = at.allDay
    ? `EXDATE;VALUE=DATE:${except.map(bare).join(",")}`
    : `EXDATE;TZID=${tz}:${except.map((d) => `${bare(d)}T${hourOf(at.start).replace(":", "")}00`).join(",")}`;
  return [...RULES[repeat], out];
}

/**
 * The rule of a series that moves: the days taken out follow the new hour, and a weekly
 * Thursday moved to Friday repeats on Fridays. Null when only Google can do it.
 */
export function movedRules(lines: string[], before: Local, after: Local): string[] | null {
  const minutes = minutesBetween(before, after);
  if (!minutes) return lines;
  let rules = lines;
  if (dayOf(before) !== dayOf(after)) {
    const repeat = repeatOf(lines, dayOf(before));
    if (repeat === "autre") return null;
    rules = [...RULES[repeat], ...lines.filter((l) => !/^RRULE/i.test(l))];
  }
  const shift = (all: string, d: string, h?: string) => {
    const at = addMinutes(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T${h ? `${h.slice(0, 2)}:${h.slice(2, 4)}` : "00:00"}`, minutes).replace(/[-:]/g, "");
    return h ? `${at}${h.slice(4)}` : at.slice(0, 8);
  };
  return rules.map((l) => {
    const cut = l.indexOf(":");
    return /^EXDATE/i.test(l) ? l.slice(0, cut) + l.slice(cut).replace(/(\d{8})(?:T(\d{6}))?/g, shift) : l;
  });
}

/** Is it one of the rhythms Delta knows how to write? */
export function repeatOf(lines: string[], first: Day): Cadence {
  const rules = lines.filter((l) => /^RRULE/i.test(l));
  // Days taken out change nothing to the rhythm.
  if (rules.length !== 1 || lines.some((l) => !/^(RRULE|EXDATE)/i.test(l))) return "autre";
  const parts = new Map(rules[0].replace(/^RRULE:/i, "").toUpperCase().split(";").map((x) => x.split("=") as [string, string]));
  parts.delete("WKST");
  if (parts.get("INTERVAL") === "1") parts.delete("INTERVAL");
  const kind = parts.get("FREQ");
  const days = parts.get("BYDAY")?.split(",").sort().join();
  parts.delete("FREQ");
  parts.delete("BYDAY");
  if (kind === "MONTHLY" && parts.get("BYMONTHDAY") === String(Number(first.slice(8)))) parts.delete("BYMONTHDAY");
  if (parts.size) return "autre";
  const own = DAY[weekday(first) - 1];
  if (kind === "DAILY" && !days) return "jour";
  if (kind === "WEEKLY" && days === "FR,MO,TH,TU,WE") return "ouvres";
  if (kind === "WEEKLY" && (!days || days === own)) return "semaine";
  if (kind === "MONTHLY" && !days) return "mois";
  if (kind === "YEARLY" && !days) return "an";
  return "autre";
}

// ---------- Writing ----------

type Times = Pick<EventDraft, "start" | "end" | "allDay">;

function moments({ start, end, allDay }: Times, tz: string): { start: Moment; end: Moment } {
  if (allDay) {
    const last = end && dayOf(end) > dayOf(start) ? dayOf(end) : dayOf(start);
    return { start: { date: dayOf(start) }, end: { date: addDays(last, 1) } };
  }
  const until: Local = end && end > start ? end : addMinutes(start, 60);
  return { start: { dateTime: `${start}:00`, timeZone: tz }, end: { dateTime: `${until}:00`, timeZone: tz } };
}

export function newEvent(e: EventDraft & { repeat: Repeat; except?: Day[] }, tz: string) {
  const rules = recurrence(e.repeat, e.except, e, tz);
  return {
    summary: e.title,
    ...(e.place ? { location: e.place } : {}),
    ...(e.notes ? { description: e.notes } : {}),
    ...moments(e, tz),
    ...(rules.length ? { recurrence: rules } : {}),
  };
}

export interface EventChange extends Partial<EventDraft> {
  /** The rule of the series, word for word. */
  rules?: string[];
}

/** Only what changes is sent, so that nothing else in the event is lost. */
export function changedEvent(change: EventChange, tz: string): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (change.title !== undefined) body.summary = change.title;
  if (change.place !== undefined) body.location = change.place;
  if (change.notes !== undefined) body.description = change.notes;
  if (change.repeat !== undefined && change.repeat !== "autre") body.recurrence = RULES[change.repeat];
  else if (change.rules) body.recurrence = change.rules;
  if (change.start !== undefined) {
    // From a whole day to an hour, or back: the other way of writing must be cleared.
    const other: Moment = change.allDay ? { dateTime: null, timeZone: null } : { date: null };
    const { start, end } = moments({ start: change.start, end: change.end ?? null, allDay: Boolean(change.allDay) }, tz);
    body.start = { ...other, ...start };
    body.end = { ...other, ...end };
  }
  return body;
}

/** The secret iCal address of a Google calendar holds its name: the same calendar must not count twice. */
export function calendarInAddress(url: string): string | null {
  const m = /^https:\/\/(?:www\.|calendar\.)google\.com\/calendar\/ical\/([^/]+)\//.exec(url);
  try {
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

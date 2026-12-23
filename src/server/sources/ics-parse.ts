import ICAL from "ical.js";
import { addDays, sortOccurrences, toLocal } from "@/core/time";
import type { Day, Local, Occurrence } from "@/core/types";

type Time = InstanceType<typeof ICAL.Time>;
type Component = InstanceType<typeof ICAL.Component>;

const two = (n: number) => String(n).padStart(2, "0");

function local(t: Time, tz: string): Local {
  // A time without a zone means "at that hour, wherever you are".
  if (t.isDate || !t.zone || t.zone.tzid === "floating") {
    return `${t.year}-${two(t.month)}-${two(t.day)}T${two(t.isDate ? 0 : t.hour)}:${two(t.isDate ? 0 : t.minute)}`;
  }
  return toLocal(t.toJSDate(), tz);
}

/** Every appointment of an iCalendar file between two days, series unrolled. */
export function parseCalendar(text: string, id: string, name: string, from: Day, to: Day, tz: string): Occurrence[] {
  const root = new ICAL.Component(ICAL.parse(text) as unknown as [string, unknown[], unknown[]]);
  for (const zone of root.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(zone);

  const events = root.getAllSubcomponents("vevent");
  const moved = new Map<string, Component[]>();
  for (const e of events) {
    if (!e.hasProperty("recurrence-id")) continue;
    const uid = String(e.getFirstPropertyValue("uid"));
    moved.set(uid, [...(moved.get(uid) ?? []), e]);
  }

  const out: Occurrence[] = [];
  const add = (uid: string, item: InstanceType<typeof ICAL.Event>, start: Time, end: Time | null, repeats: boolean) => {
    if (String(item.component.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED") return;
    const allDay = start.isDate;
    const s = local(start, tz);
    let e = end && end.compare(start) > 0 ? local(end, tz) : null;
    // The end of a whole-day event is the morning after.
    if (allDay && e) e = addDays(e.slice(0, 10), -1) > s.slice(0, 10) ? `${addDays(e.slice(0, 10), -1)}T23:59` : null;
    if (s.slice(0, 10) > to || (e ?? s).slice(0, 10) < from) return;
    out.push({
      id: `${id}:${uid}:${s}`,
      title: String(item.summary ?? "").trim() || "Sans titre",
      start: s,
      end: e,
      allDay,
      place: String(item.location ?? "").replace(/\s+/g, " ").trim(),
      repeat: repeats ? "semaine" : "jamais",
      calendar: name,
    });
  };

  for (const component of events) {
    if (component.hasProperty("recurrence-id")) continue;
    try {
      const uid = String(component.getFirstPropertyValue("uid") ?? out.length);
      const event = new ICAL.Event(component, { exceptions: moved.get(uid) ?? [] });
      if (!event.isRecurring()) {
        add(uid, event, event.startDate, event.endDate, false);
        continue;
      }
      const it = event.iterator();
      let next: Time | null;
      // Series may have begun years ago: unroll them, but never for ever.
      for (let i = 0; i < 6000 && (next = it.next() as Time | null); i++) {
        const day = local(next, tz).slice(0, 10);
        if (day > addDays(to, 1)) break;
        if (day < addDays(from, -31)) continue;
        const o = event.getOccurrenceDetails(next);
        add(uid, o.item, o.startDate, o.endDate, true);
      }
    } catch {
      // One unreadable event must not hide the others.
    }
  }
  return sortOccurrences(out);
}

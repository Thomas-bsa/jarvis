import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarInAddress, changedEvent, draftOf, movedRules, newEvent, readEvent, recurrence, repeatOf, type GoogleCalendar, type GoogleEvent } from "@/core/gcal";
import { plain } from "@/core/text";

const TZ = "Europe/Paris";
const cal: GoogleCalendar = { id: "ada@example.com", name: "Perso", main: true, writable: true, shown: true };
const mine = { email: "ada@example.com", self: true };

test("un rendez-vous de Google Agenda, à l'heure d'ici", () => {
  const o = readEvent({ id: "a1", summary: " Dentiste ", location: "12 rue\n des Lilas", organizer: mine, start: { dateTime: "2026-12-24T14:30:00Z" }, end: { dateTime: "2026-12-24T16:15:00+01:00" } }, cal, TZ);
  assert.deepEqual(o, {
    id: "a1", title: "Dentiste", start: "2026-12-24T15:30", end: "2026-12-24T16:15", allDay: false, place: "12 rue des Lilas",
    repeat: "jamais", calendar: "Perso", google: { calendar: "ada@example.com", event: "a1", series: null, editable: true, main: true },
  });
});

test("journées entières : Google compte jusqu'au lendemain", () => {
  const one = readEvent({ id: "b1", summary: "Férié", start: { date: "2026-12-25" }, end: { date: "2026-12-26" } }, cal, TZ)!;
  assert.deepEqual([one.start, one.end, one.allDay], ["2026-12-25T00:00", null, true]);
  const three = readEvent({ id: "b2", summary: "Ski", start: { date: "2026-12-29" }, end: { date: "2027-01-01" } }, cal, TZ)!;
  assert.deepEqual([three.start, three.end], ["2026-12-29T00:00", "2026-12-31T23:59"]);
});

test("ce qui ne doit pas apparaître, ce qui ne se modifie pas d'ici", () => {
  const e: GoogleEvent = { id: "c1", summary: "Réunion", start: { dateTime: "2026-12-24T09:00:00+01:00" }, end: { dateTime: "2026-12-24T10:00:00+01:00" } };
  const paul = { email: "paul@example.com" };
  assert.equal(readEvent({ ...e, status: "cancelled" }, cal, TZ), null);
  assert.equal(readEvent({ ...e, eventType: "workingLocation" }, cal, TZ), null);
  assert.equal(readEvent({ ...e, organizer: paul, attendees: [{ self: true, responseStatus: "declined" }] }, cal, TZ), null);
  assert.equal(readEvent({ ...e, organizer: paul }, cal, TZ)!.google!.editable, false);
  assert.equal(readEvent({ ...e, organizer: paul, guestsCanModify: true }, cal, TZ)!.google!.editable, true);
  assert.equal(readEvent({ ...e, organizer: mine }, { ...cal, writable: false }, TZ)!.google!.editable, false);
  assert.equal(readEvent({ ...e, organizer: mine, eventType: "birthday" }, cal, TZ)!.google!.editable, false);
  assert.equal(readEvent({ ...e, summary: undefined }, cal, TZ)!.title, "Créneau pris");
  assert.equal(readEvent({ ...e, recurringEventId: "c0" }, cal, TZ)!.repeat, "autre");
});

test("les rythmes que Delta reconnaît", () => {
  const thursday = "2026-12-24";
  const is = (rule: string, more: string[] = []) => repeatOf([`RRULE:${rule}`, ...more], thursday);
  assert.equal(is("FREQ=DAILY"), "jour");
  assert.equal(is("FREQ=WEEKLY;WKST=MO;BYDAY=MO,TU,WE,TH,FR"), "ouvres");
  assert.equal(is("FREQ=WEEKLY;BYDAY=TH"), "semaine");
  assert.equal(is("FREQ=WEEKLY;INTERVAL=1"), "semaine");
  assert.equal(is("FREQ=MONTHLY;BYMONTHDAY=24"), "mois");
  assert.equal(is("FREQ=YEARLY", ["EXDATE;TZID=Europe/Paris:20271224T090000"]), "an");
  for (const odd of ["FREQ=WEEKLY;BYDAY=FR", "FREQ=WEEKLY;INTERVAL=2", "FREQ=WEEKLY;UNTIL=20270601T000000Z", "FREQ=MONTHLY;BYDAY=4TH", "FREQ=DAILY;COUNT=5"]) assert.equal(is(odd), "autre", odd);
  assert.equal(is("FREQ=DAILY", ["RDATE:20270101T090000Z"]), "autre");
});

test("écrire dans Google Agenda", () => {
  const base = { title: "Cours", place: "", notes: "", start: "2026-12-24T09:00", end: "2026-12-24T10:30", allDay: false };
  assert.deepEqual(newEvent({ ...base, repeat: "semaine", except: ["2026-12-31"] }, TZ), {
    summary: "Cours",
    start: { dateTime: "2026-12-24T09:00:00", timeZone: TZ },
    end: { dateTime: "2026-12-24T10:30:00", timeZone: TZ },
    recurrence: ["RRULE:FREQ=WEEKLY", "EXDATE;TZID=Europe/Paris:20261231T090000"],
  });
  assert.deepEqual(newEvent({ ...base, start: "2026-12-29T00:00", end: "2026-12-31T23:59", allDay: true, repeat: "jamais" }, TZ), {
    summary: "Cours", start: { date: "2026-12-29" }, end: { date: "2027-01-01" },
  });
  // Without an end, an hour is assumed.
  assert.equal(newEvent({ ...base, end: null, repeat: "jamais" }, TZ).end.dateTime, "2026-12-24T10:00:00");
  assert.deepEqual(recurrence("jour", ["2026-12-30"], { start: "2026-12-24T00:00", allDay: true }), ["RRULE:FREQ=DAILY", "EXDATE;VALUE=DATE:20261230"]);
});

test("déplacer une série : les jours retirés et le jour de la semaine suivent", () => {
  const rules = ["RRULE:FREQ=WEEKLY;BYDAY=TH", "EXDATE;TZID=Europe/Paris:20261231T090000,20270107T090000"];
  const from = "2026-12-24T09:00";
  assert.deepEqual(movedRules(rules, from, from), rules);
  assert.deepEqual(movedRules(rules, from, "2026-12-24T10:30"), ["RRULE:FREQ=WEEKLY;BYDAY=TH", "EXDATE;TZID=Europe/Paris:20261231T103000,20270107T103000"]);
  assert.deepEqual(movedRules(rules, from, "2026-12-25T09:00"), ["RRULE:FREQ=WEEKLY", "EXDATE;TZID=Europe/Paris:20270101T090000,20270108T090000"]);
  assert.deepEqual(movedRules(["RRULE:FREQ=DAILY", "EXDATE;VALUE=DATE:20261231"], "2026-12-24T00:00", "2026-12-25T00:00"), ["RRULE:FREQ=DAILY", "EXDATE;VALUE=DATE:20270101"]);
  assert.equal(movedRules(["RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TH"], from, "2026-12-25T09:00"), null);
  assert.deepEqual(movedRules(["RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TH"], from, "2026-12-24T11:00"), ["RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TH"]);
});

test("modifier : seul ce qui change est envoyé", () => {
  assert.deepEqual(changedEvent({ title: "Oral" }, TZ), { summary: "Oral" });
  assert.deepEqual(changedEvent({ place: "" }, TZ), { location: "" });
  assert.deepEqual(changedEvent({ repeat: "autre" }, TZ), {});
  assert.deepEqual(changedEvent({ repeat: "jamais" }, TZ), { recurrence: [] });
  assert.deepEqual(changedEvent({ start: "2026-12-24T00:00", end: null, allDay: true }, TZ), {
    start: { dateTime: null, timeZone: null, date: "2026-12-24" }, end: { dateTime: null, timeZone: null, date: "2026-12-25" },
  });
  assert.deepEqual(changedEvent({ start: "2026-12-24T18:00", end: "2026-12-24T19:00", allDay: false }, TZ), {
    start: { date: null, dateTime: "2026-12-24T18:00:00", timeZone: TZ }, end: { date: null, dateTime: "2026-12-24T19:00:00", timeZone: TZ },
  });
});

test("notes et adresses venues de Google", () => {
  assert.equal(plain("Bonjour&nbsp;Ada,<br><ul><li>le dossier</li><li>3 &lt; 5</li></ul><b>À&nbsp;demain</b>"), "Bonjour Ada,\n- le dossier\n- 3 < 5\n\nÀ demain");
  assert.equal(plain("Sans rien : 3 < 5 et a > b"), "Sans rien : 3 < 5 et a > b");
  assert.equal(calendarInAddress("https://calendar.google.com/calendar/ical/ada%40example.com/private-abc/basic.ics"), "ada@example.com");
  assert.equal(calendarInAddress("https://p01.icloud.com/published/2/abc"), null);
  assert.equal(draftOf({ id: "x", summary: "Yoga", description: "a<br>b", recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TH"], start: { dateTime: "2026-12-24T18:00:00+01:00" }, end: { dateTime: "2026-12-24T19:00:00+01:00" } }, TZ)!.repeat, "semaine");
});

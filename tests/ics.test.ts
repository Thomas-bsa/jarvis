import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCalendar } from "@/server/sources/ics-parse";
import { calendarUrl } from "@/server/sources/ics";
import { parseFeed } from "@/server/sources/news";

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//test//FR
BEGIN:VTIMEZONE
TZID:Europe/Paris
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
TZNAME:CEST
DTSTART:19700329T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
TZNAME:CET
DTSTART:19701025T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
END:STANDARD
END:VTIMEZONE
BEGIN:VEVENT
UID:cours@test
SUMMARY:Cours de physique
LOCATION:Salle 12
DTSTART;TZID=Europe/Paris:20260907T080000
DTEND;TZID=Europe/Paris:20260907T100000
RRULE:FREQ=WEEKLY;BYDAY=MO,WE
EXDATE;TZID=Europe/Paris:20261221T080000
END:VEVENT
BEGIN:VEVENT
UID:cours@test
RECURRENCE-ID;TZID=Europe/Paris:20261223T080000
SUMMARY:Cours de physique (déplacé)
DTSTART;TZID=Europe/Paris:20261223T140000
DTEND;TZID=Europe/Paris:20261223T160000
END:VEVENT
BEGIN:VEVENT
UID:vol@test
SUMMARY:Train
DTSTART:20261224T163000Z
DTEND:20261224T190000Z
END:VEVENT
BEGIN:VEVENT
UID:vacances@test
SUMMARY:Vacances
DTSTART;VALUE=DATE:20261219
DTEND;VALUE=DATE:20270104
END:VEVENT
BEGIN:VEVENT
UID:annule@test
SUMMARY:Annulé
STATUS:CANCELLED
DTSTART:20261224T100000Z
END:VEVENT
END:VCALENDAR`;

test("agenda connecté : séries, exceptions, fuseaux, journées entières", () => {
  const list = parseCalendar(ICS.replace(/\n/g, "\r\n"), "c1", "École", "2026-12-21", "2026-12-30", "Europe/Paris");
  assert.deepEqual(
    list.map((o) => [o.start, o.end, o.title, o.allDay]),
    [
      ["2026-12-19T00:00", "2027-01-03T23:59", "Vacances", true],
      ["2026-12-23T14:00", "2026-12-23T16:00", "Cours de physique (déplacé)", false],
      ["2026-12-24T17:30", "2026-12-24T20:00", "Train", false],
      ["2026-12-28T08:00", "2026-12-28T10:00", "Cours de physique", false],
      ["2026-12-30T08:00", "2026-12-30T10:00", "Cours de physique", false],
    ]
  );
  assert.equal(list[1].calendar, "École");
});

test("adresses d'agenda", () => {
  assert.equal(calendarUrl("webcal://p01.example.com/a.ics"), "https://p01.example.com/a.ics");
  assert.equal(calendarUrl("javascript:alert(1)"), null);
  assert.equal(calendarUrl("n'importe quoi"), null);
});

test("titres de presse", () => {
  const items = parseFeed(`<rss><channel><item><title>Le vaccin &amp; l&#39;espoir - Le Monde</title><link>https://news.google.com/a?x=1&amp;y=2</link><pubDate>Wed, 23 Dec 2026 10:00:00 GMT</pubDate><source url="https://lemonde.fr">Le Monde</source></item>
  <item><title><![CDATA[Un titre <b>gras</b>]]></title><link>https://a.fr/1</link></item><item><title>Piège</title><link>javascript:alert(1)</link></item></channel></rss>`);
  assert.deepEqual(items, [
    { title: "Le vaccin & l'espoir", source: "Le Monde", url: "https://news.google.com/a?x=1&y=2", at: "2026-12-23T10:00:00.000Z" },
    { title: "Un titre gras", source: "", url: "https://a.fr/1", at: "" },
  ]);
});

import type { Metadata } from "next";
import { healthInALine } from "@/core/health";
import { addDays, dayOf, now, parseLocal, weekday } from "@/core/time";
import { SOON, agendaBetween, remindersBetween } from "@/server/agenda";
import { requireOwner } from "@/server/auth";
import { db } from "@/server/db";
import { calendarList, targetOf } from "@/server/google/calendar";
import { healthBetween } from "@/server/google/health";
import { getLink, has, type GoogleLink } from "@/server/google/link";
import { within } from "@/server/later";
import { getProfile } from "@/server/profile";
import type { Places } from "@/ui/agenda-forms";
import { DayPage } from "@/ui/day";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Journée" };

export default async function Journee({ searchParams }: PageProps<"/journee">) {
  await requireOwner();
  const { jour } = await searchParams;
  const profile = await getProfile();
  const current = now(profile.city.tz);
  const day = dayOf(parseLocal(jour) ?? current);
  const monday = addDays(day, 1 - weekday(day));
  const sunday = addDays(monday, 6);

  const link = await getLink();
  const [{ items, silent }, reminders, { event, item }, places, measured] = await Promise.all([
    agendaBetween(monday, sunday, profile, SOON),
    remindersBetween(`${monday}T00:00`, `${sunday}T23:59`),
    db.several("event", "item"),
    whereToWrite(link),
    healthBetween(day, day),
  ]);
  const shown = new Set(items.map((o) => o.id));

  return (
    <DayPage
      key={day}
      now={current}
      day={day}
      monday={monday}
      items={items}
      reminders={reminders}
      events={Object.fromEntries(event.filter((e) => shown.has(e.id)).map((e) => [e.id, e]))}
      entries={item.map(({ id, list, text, done, due }) => ({ id, list, text, done, due }))}
      silent={silent}
      places={places}
      health={healthInALine(measured, day) || (has(link, "sante") && day === dayOf(current) ? "Sommeil, pas, cœur, sport" : "")}
    />
  );
}

/** The calendars of Google Agenda that a new event can go to. */
async function whereToWrite(link: GoogleLink): Promise<Places | null> {
  if (!has(link, "agenda")) return null;
  const list = await within(SOON, calendarList(link).catch(() => []), []);
  return { list: list.filter((c) => c.writable).map(({ id, name }) => ({ id, name })), usual: targetOf(list, link)?.id ?? "delta" };
}

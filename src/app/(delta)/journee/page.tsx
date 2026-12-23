import type { Metadata } from "next";
import { addDays, dayOf, now, parseLocal, weekday } from "@/core/time";
import { requireOwner } from "@/server/auth";
import { db } from "@/server/db";
import { getProfile } from "@/server/profile";
import { agendaBetween, remindersBetween } from "@/server/tools/agenda";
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

  const [{ items, silent }, reminders, { event, item }] = await Promise.all([
    agendaBetween(monday, sunday, profile),
    remindersBetween(`${monday}T00:00`, `${sunday}T23:59`),
    db.several("event", "item"),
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
    />
  );
}

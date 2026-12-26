import type { Metadata } from "next";
import { now, toLocal } from "@/core/time";
import { requireOwner } from "@/server/auth";
import { databaseVariable, db } from "@/server/db";
import { getProfile } from "@/server/profile";
import { clockRunning } from "@/server/readiness";
import { nextRun } from "@/server/today";
import { ProtocolsPage } from "@/ui/protocols";

export const dynamic = "force-dynamic";
/** The first look of a watch goes on after the answer. */
export const maxDuration = 60;
export const metadata: Metadata = { title: "Protocoles" };

export default async function Protocoles() {
  await requireOwner();
  const [profile, { protocol, connection, watch }, running] = await Promise.all([getProfile(), db.several("protocol", "connection", "watch"), clockRunning()]);
  const current = now(profile.city.tz);
  return (
    <ProtocolsPage
      now={current}
      clock={running || !databaseVariable()}
      protocols={protocol.map(({ id, name, instruction, time, days, active }) => ({ id, name, instruction, time, days, active, next: nextRun({ time, days, active }, current) }))}
      watches={watch.map(({ id, what, page, every, once, active, last, known, news, newsAt, failures }) => ({
        id, what, page, every, once, active, known, news, failures,
        last: last && toLocal(new Date(last), profile.city.tz),
        newsAt: newsAt && toLocal(new Date(newsAt), profile.city.tz),
      }))}
      connections={connection.map(({ id, name, description, url, method, body, header }) => ({ id, name, description, url, method, body, header }))}
    />
  );
}

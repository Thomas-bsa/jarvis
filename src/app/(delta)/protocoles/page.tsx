import type { Metadata } from "next";
import { now } from "@/core/time";
import { requireOwner } from "@/server/auth";
import { databaseVariable, db } from "@/server/db";
import { getProfile } from "@/server/profile";
import { clockRunning } from "@/server/readiness";
import { nextRun } from "@/server/today";
import { ProtocolsPage } from "@/ui/protocols";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Protocoles" };

export default async function Protocoles() {
  await requireOwner();
  const [profile, { protocol, connection }, running] = await Promise.all([getProfile(), db.several("protocol", "connection"), clockRunning()]);
  const current = now(profile.city.tz);
  return (
    <ProtocolsPage
      now={current}
      clock={running || !databaseVariable()}
      protocols={protocol.map(({ id, name, instruction, time, days, active }) => ({ id, name, instruction, time, days, active, next: nextRun({ time, days, active }, current) }))}
      connections={connection.map(({ id, name, description, url, method, body, header }) => ({ id, name, description, url, method, body, header }))}
    />
  );
}

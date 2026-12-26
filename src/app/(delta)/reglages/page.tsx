import type { Metadata } from "next";
import { headers } from "next/headers";
import { endingOf } from "@/core/linking";
import { dayOf, nearDay, now, toLocal } from "@/core/time";
import { MIN_CODE, devicesOpen, requireOwner } from "@/server/auth";
import { databaseVariable, db } from "@/server/db";
import { googleState } from "@/server/google/state";
import { clockInstalled, clockKey, siteUrl } from "@/server/horloge";
import { getProfile } from "@/server/profile";
import { clockRunning } from "@/server/readiness";
import { spareState } from "@/server/spares";
import { telegramState } from "@/server/telegram/link";
import { SettingsPage } from "@/ui/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Réglages" };

export default async function Reglages({ searchParams }: PageProps<"/reglages">) {
  await requireOwner();
  const [profile, calendars, running, installed, key, devices, telegram, spares, h] = await Promise.all([
    getProfile(),
    db.all("calendar"),
    clockRunning(),
    clockInstalled(),
    clockKey(),
    devicesOpen(),
    telegramState(),
    spareState(),
    headers(),
  ]);
  const site = siteUrl({ host: h.get("x-forwarded-host") ?? h.get("host") ?? "", proto: h.get("x-forwarded-proto") ?? "http" });
  const tz = profile.city.tz;
  const today = dayOf(now(tz));
  const google = await googleState(profile, site);
  return (
    <SettingsPage
      profile={profile}
      calendars={calendars.map((c) => ({ id: c.id, name: c.name, host: hostOf(c.url), twin: google.twins.includes(c.id) }))}
      google={google}
      telegram={telegram}
      spares={spares}
      ending={endingOf((await searchParams).google)}
      clock={{ running, installed, builtIn: Boolean(databaseVariable()), address: `${site}/api/horloge?cle=${key}` }}
      trial={process.env.VERCEL_ENV === "preview"}
      devices={devices.map((d) => ({ label: d.label, seen: nearDay(dayOf(toLocal(new Date(d.seen), tz)), today), current: d.current }))}
      minCode={MIN_CODE}
    />
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

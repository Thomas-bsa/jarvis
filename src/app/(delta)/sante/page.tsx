import type { Metadata } from "next";
import { lighter } from "@/core/health";
import { addDays, ago, dayOf, now, toLocal } from "@/core/time";
import { requireOwner } from "@/server/auth";
import { healthBetween, healthState } from "@/server/google/health";
import { getLink, has } from "@/server/google/link";
import { getProfile } from "@/server/profile";
import { HealthPage } from "@/ui/health";

export const dynamic = "force-dynamic";
/** The first reading brings three months back. */
export const maxDuration = 60;
export const metadata: Metadata = { title: "Santé" };

export default async function Sante() {
  await requireOwner();
  const profile = await getProfile();
  const tz = profile.city.tz;
  const today = dayOf(now(tz));
  const [days, state, link] = await Promise.all([healthBetween(addDays(today, -89), today), healthState(), getLink()]);
  const linked = has(link, "sante");
  return (
    <HealthPage
      today={today}
      days={lighter(days)}
      linked={linked}
      last={state.last && ago(toLocal(new Date(state.last), tz), now(tz))}
      stale={!link.cut && (state.since !== link.since || !state.tried || state.tried < new Date(new Date().getTime() - 10 * 60000).toISOString())}
      trouble={link.cut && link.sante ? { say: `${link.cut} Relie ton compte de nouveau dans les réglages.`, link: null } : linked && state.trouble ? { say: state.trouble, link: state.link } : null}
      speaks={profile.health}
    />
  );
}

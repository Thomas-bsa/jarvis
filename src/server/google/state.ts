import "server-only";
import { ago, dayOf, daysBetween, longDay, now, toLocal } from "@/core/time";
import type { Profile } from "@/core/types";
import { SOON, isTwin } from "../agenda";
import { db } from "../db";
import { within } from "../later";
import { calendarList, isShown, targetOf } from "./calendar";
import { healthState } from "./health";
import { WINGS, getClient, getLink, has, missing, returnAddress, type GoogleError, type Wing } from "./link";

// Everything the settings show about Google, already in words.

export interface GoogleState {
  /** Values to carry to the Google project, exactly. */
  site: string;
  back: string;
  keys: boolean;
  /** Null as long as no account is linked. */
  link: {
    /** "aujourd'hui", or "depuis le jeudi 12 novembre". */
    since: string;
    agenda: boolean;
    courrier: boolean;
    sante: boolean;
    cut: string | null;
    /** Days left when the project was not published. */
    ends: number | null;
    /** Google has already let Delta into the mailbox. */
    mail: boolean;
    /** What was left unticked on Google's page. */
    missing: Wing[];
  } | null;
  calendars: { id: string; name: string; main: boolean; writable: boolean; shown: boolean }[];
  /** Calendar where new events go, or "delta". */
  target: string;
  /** Why the calendars cannot be read, and where to put it right. Late: they are on their way. */
  trouble: { say: string; link: string | null; late?: boolean } | null;
  /** Events still in Delta's own agenda. */
  own: number;
  /** iCal copies of calendars that Google already gives. */
  twins: string[];
  health: { last: string | null; trouble: string | null; link: string | null; days: number };
}

export async function googleState(profile: Profile, site: string): Promise<GoogleState> {
  const [keys, link, health, { event, calendar }, months] = await Promise.all([getClient(), getLink(), healthState(), db.several("event", "calendar"), db.all("health")]);
  const tz = profile.city.tz;
  const current = now(tz);
  const on = has(link, "agenda") && !link.cut;
  let trouble: GoogleState["trouble"] = null;
  const look = () =>
    calendarList(link).catch((e: GoogleError) => {
      trouble = { say: e.message, link: e.link ?? null };
      return [];
    });
  const found = on ? await within(SOON, look(), null) : [];
  if (!found) trouble = { say: "Google tarde à répondre. Tes agendas s'afficheront dans un instant.", link: null, late: true };
  const list = found ?? [];
  const read = new Set(list.filter((c) => isShown(c, link)).map((c) => c.id));
  const left = link.ends ? daysBetween(dayOf(current), dayOf(toLocal(new Date(link.ends), tz))) : null;
  const since = link.since ? dayOf(toLocal(new Date(link.since), tz)) : "";
  return {
    site,
    back: returnAddress(site),
    keys: Boolean(keys),
    link: link.since
      ? {
          since: since === dayOf(current) ? "aujourd'hui" : `depuis le ${longDay(since, dayOf(current))}`,
          agenda: link.agenda,
          courrier: link.courrier,
          sante: link.sante,
          cut: link.cut,
          ends: left,
          mail: link.granted.some((s) => s.startsWith("gmail.")),
          missing: WINGS.filter((w) => missing(link, w).length),
        }
      : null,
    calendars: list.map((c) => ({ id: c.id, name: c.name, main: c.main, writable: c.writable, shown: isShown(c, link) })),
    target: targetOf(list, link)?.id ?? "delta",
    trouble,
    own: event.length,
    twins: calendar.filter((c) => isTwin(c, read)).map((c) => c.id),
    health: { last: health.last ? ago(toLocal(new Date(health.last), tz), current) : null, trouble: health.trouble, link: health.link, days: months.reduce((n, m) => n + Object.keys(m.days).length, 0) },
  };
}

import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { clip } from "@/core/text";
import { addDays, addMinutes, clock, dayOf, duration, hourOf, minutesBetween, nextTime, now, toDate, toLocal, weekday } from "@/core/time";
import type { Profile } from "@/core/types";
import { agendaBetween } from "./agenda";
import { databaseVariable, db, sql, type Doc } from "./db";
import { syncHealth } from "./google/health";
import { LOG_DAYS } from "./log";
import { getProfile } from "./profile";
import { notify } from "./push";
import { converse } from "./relay";
import { resumeQuests } from "./research";
import { digestPending } from "./talks";
import { runWatches } from "./watches";

// Delta's sense of time. Something outside knocks every minute (Supabase, or any free
// clock service); Delta then rings reminders, warns of appointments and runs protocols.
// Each thing is claimed before it is done, so two knocks at once never ring twice.

export interface Report {
  reminders: number;
  warnings: number;
  protocols: number;
  digests: number;
  health: number;
  watches: number;
  quests: number;
}

/** How late a protocol may still run when the clock was stopped. */
const GRACE = 90;

export async function tick(): Promise<Report> {
  const profile = await getProfile();
  const current = now(profile.city.tz);
  await touch({ last: new Date().toISOString() });
  const report: Report = { reminders: 0, warnings: 0, protocols: 0, digests: 0, health: 0, watches: 0, quests: 0 };
  const attempt = async (key: keyof Report, work: () => Promise<number>) => {
    report[key] = await work().catch((e) => {
      console.error("horloge", key, e);
      return 0;
    });
  };
  await attempt("reminders", () => ringReminders(current));
  await attempt("warnings", () => warnAppointments(profile, current));
  // Before the protocols: the morning message may speak of the night.
  await attempt("health", () => readHealth(profile));
  await attempt("protocols", () => runProtocols(profile, current));
  await attempt("digests", () => digestPending(1));
  await attempt("quests", () => resumeQuests(profile));
  await attempt("watches", () => runWatches(profile));
  await tidy();
  await planNext(profile);
  return report;
}

async function ringReminders(current: string): Promise<number> {
  let n = 0;
  for (const r of await db.all("reminder")) {
    if (r.at > current || (r.sent && r.repeat === "jamais")) continue;
    if (!(await db.claim("mark", `rappel:${r.id}:${r.at}`, {}))) continue;
    const late = minutesBetween(r.at, current);
    await notify({
      title: late > 20 ? `Rappel (prévu à ${clock(hourOf(r.at))})` : "Rappel",
      body: r.text,
      url: "/journee",
      tag: `rappel-${r.id}`,
    });
    const next = nextTime(r.at, r.repeat, current);
    await db.patch("reminder", r.id, { sent: new Date().toISOString(), ...(next ? { at: next } : {}) });
    n++;
  }
  return n;
}

async function warnAppointments(profile: Profile, current: string): Promise<number> {
  if (!profile.warnBefore) return 0;
  const today = dayOf(current);
  const { items } = await agendaBetween(today, addDays(today, 1), profile);
  let n = 0;
  for (const o of items) {
    if (o.allDay || o.start <= current || addMinutes(o.start, -profile.warnBefore) > current) continue;
    if (!(await db.claim("mark", `rdv:${o.id}:${o.start}`, {}))) continue;
    await notify({
      title: o.title,
      body: `Dans ${duration(minutesBetween(current, o.start))}, à ${clock(hourOf(o.start))}${o.place ? ` · ${o.place}` : ""}`,
      url: "/journee",
      tag: `rdv-${o.id}`,
    });
    n++;
  }
  return n;
}

/** Once an hour, and never long enough to make a protocol late. */
async function readHealth(profile: Profile): Promise<number> {
  const begun = new Date().toISOString();
  let timer: NodeJS.Timeout;
  const late = new Promise<null>((ok) => (timer = setTimeout(() => ok(null), 20000)));
  const state = await Promise.race([syncHealth(profile, 50), late]).finally(() => clearTimeout(timer));
  return state?.last && state.last >= begun ? 1 : 0;
}

async function runProtocols(profile: Profile, current: string): Promise<number> {
  const today = dayOf(current);
  let n = 0;
  for (const p of await db.all("protocol")) {
    if (!p.active || !p.time || !p.days.includes(weekday(today))) continue;
    const late = minutesBetween(`${today}T${p.time}`, current);
    if (late < 0 || late > GRACE) continue;
    if (!(await db.claim("mark", `protocole:${p.id}:${today}`, {}))) continue;
    await runAlone(p, profile);
    n++;
  }
  return n;
}

/** Runs a protocol while nobody is there, and leaves the result for later. */
export async function runAlone(p: Doc<"protocol">, profile: Profile): Promise<void> {
  try {
    const { text } = await converse({
      profile,
      place: "seul",
      timeout: 60000,
      lines: [
        {
          who: "moi",
          text: `[Protocole « ${p.name} », lancé automatiquement. Je ne suis pas devant l'écran : ne pose pas de question, fais ce qui est demandé et écris le message que j'écouterai en arrivant, en 120 mots au plus.]\n${p.instruction}`,
        },
      ],
    });
    if (!text) throw new Error("empty");
    const id = await db.add("brief", { protocol: p.id, title: p.name, text, at: new Date().toISOString(), heard: false });
    await notify({ title: p.name, body: clip(text, 180), full: text, url: `/?message=${id}`, tag: `protocole-${p.id}` });
  } catch (e) {
    console.error("protocole", p.name, e);
    await notify({ title: p.name, body: "C'est l'heure. Touche pour lancer le protocole avec Delta.", url: `/?protocole=${p.id}`, tag: `protocole-${p.id}` });
  }
}

async function tidy(): Promise<void> {
  const ago = (days: number) => new Date(Date.now() - days * 86400000);
  try {
    await db.removeBefore("mark", ago(9));
    await db.removeBefore("attempt", ago(1));
    await db.removeBefore("brief", ago(30));
    await db.removeBefore("cache", ago(20));
    await db.removeBefore("quest", ago(30));
    await db.removeBefore("held", ago(1));
    await db.removeBefore("log", ago(LOG_DAYS));
    const done = (await db.all("reminder")).filter((r) => r.sent && r.repeat === "jamais" && Date.parse(r.sent) < ago(3).getTime());
    await db.remove("reminder", ...done.map((r) => r.id));
  } catch (e) {
    console.error("horloge tidy", e);
  }
}

async function touch(change: Record<string, unknown>) {
  if (!(await db.patch("state", "horloge", change))) await db.put("state", "horloge", change);
}

/** Notes the next moment something is due, so that the clock in Supabase only knocks when needed. */
export async function planNext(known?: Profile): Promise<void> {
  try {
    const profile = known ?? (await getProfile());
    const tz = profile.city.tz;
    const current = now(tz);
    const today = dayOf(current);
    const { reminder, protocol, watch } = await db.several("reminder", "protocol", "watch");
    const times = reminder.filter((r) => !r.sent || r.repeat !== "jamais").map((r) => r.at);
    if (profile.warnBefore) {
      const { items } = await agendaBetween(today, addDays(today, 1), profile);
      for (const o of items) if (!o.allDay && o.start > current) times.push(addMinutes(o.start, -profile.warnBefore));
    }
    for (const p of protocol) {
      if (!p.active || !p.time) continue;
      for (let i = 0; i < 8; i++) {
        const at = `${addDays(today, i)}T${p.time}`;
        if (at > current && p.days.includes(weekday(dayOf(at)))) {
          times.push(at);
          break;
        }
      }
    }
    // A look that is due but still waiting its turn is taken a minute from now.
    for (const w of watch) if (w.active) times.push(Date.parse(w.next) <= Date.now() ? addMinutes(current, 1) : addMinutes(toLocal(new Date(w.next), tz), 1));
    const next = times.filter((t) => t > current).sort()[0];
    await touch({ next: next ? toDate(next, tz).toISOString() : null });
  } catch (e) {
    // The clock also knocks every quarter of an hour: nothing is lost, only delayed.
    console.error("horloge plan", e);
  }
}

// ---------- The knock ----------

export async function clockKey(): Promise<string> {
  const stored = await db.get("secret", "horloge");
  if (stored) return stored.key;
  await db.claim("secret", "horloge", { key: randomBytes(24).toString("base64url") });
  return (await db.get("secret", "horloge"))!.key;
}

export async function rightKey(given: string): Promise<boolean> {
  const wanted = Buffer.from(await clockKey());
  const got = Buffer.from(given);
  return got.length === wanted.length && timingSafeEqual(got, wanted);
}

/** Nothing due and all well: answer at once, without waking everything up. */
export async function nothingDue(): Promise<boolean> {
  const s = await db.get("state", "horloge");
  if (typeof s?.last !== "string") return false;
  const next = typeof s.next === "string" ? Date.parse(s.next) : Infinity;
  return Date.now() - Date.parse(s.last) < 14 * 60 * 1000 && next > Date.now();
}

const JOB = "delta-horloge";
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Public address of the site: a preview address would be behind Vercel's own login. */
export const siteUrl = (request: { host: string; proto: string }) =>
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : `${request.proto}://${request.host}`;

/** Starts a clock inside the database itself: no other account, no other service. */
export async function installClock(site: string): Promise<void> {
  const key = await clockKey();
  const command = `select net.http_post(
    url := ${quote(`${site}/api/horloge`)},
    headers := ${quote(JSON.stringify({ "Content-Type": "application/json", Authorization: `Bearer ${key}` }))}::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  ) where not exists (
    select 1 from public.delta_docs
    where kind = 'state' and id = 'horloge'
      and coalesce((data->>'last')::timestamptz, 'epoch') > now() - interval '14 minutes'
      and coalesce((data->>'next')::timestamptz, 'infinity') > now()
  )`;
  await sql(async (s) => {
    await s`create extension if not exists pg_cron with schema pg_catalog`;
    await s`create extension if not exists pg_net`;
    await s`select cron.schedule(${JOB}, '* * * * *', ${command})`;
  });
  await planNext();
}

export async function removeClock(): Promise<void> {
  await sql(async (s) => {
    await s`select cron.unschedule(jobid) from cron.job where jobname = ${JOB}`;
  });
}

export async function clockInstalled(): Promise<boolean> {
  if (!databaseVariable()) return false;
  return sql(async (s) => {
    const [has] = await s`select to_regclass('cron.job') is not null as yes`;
    if (!has?.yes) return false;
    const rows = await s`select 1 from cron.job where jobname = ${JOB}`;
    return rows.length > 0;
  }).catch(() => false);
}

import "server-only";
import { addDays, addMinutes, clock, covers, dayOf, duration, hourOf, minutesBetween, now, weekday } from "@/core/time";
import { healthInALine } from "@/core/health";
import { RELEASES } from "@/core/news";
import { sunTimes } from "@/core/sun";
import { clip, plural } from "@/core/text";
import type { Local, Occurrence, Profile } from "@/core/types";
import type { DialData } from "@/ui/dial";
import { SOON, agendaBetween, remindersBetween } from "./agenda";
import { databaseVariable, db } from "./db";
import { geminiKey } from "./gemini";
import { healthBetween } from "./google/health";
import { completeLink } from "./google/link";
import { clockRunning } from "./readiness";
import { completeTelegram } from "./telegram/link";
import { urgentItems } from "./tools/lists";

// What the console shows before a word is said.

export interface Suggestion {
  label: string;
  say: string;
  /** A conversation to take up again. */
  resume?: string;
}

export interface Today {
  now: Local;
  greeting: string;
  /** One sentence on what comes next. */
  ahead: string;
  dial: DialData;
  events: Occurrence[];
  reminders: { id: string; text: string; at: Local }[];
  todo: { id: string; text: string; due: string | null }[];
  /** A message left by a protocol, not heard yet. */
  message: { id: string; title: string; text: string; at: string } | null;
  suggestions: Suggestion[];
  /** `google` is false when an authorisation was lost, `news` when some have not been read. */
  ready: { key: boolean; ringing: boolean; google: boolean; news: boolean };
  /** Last night and today's steps, when they are known. */
  health: string;
  silent: string[];
}

const IDEAS: Suggestion[] = [
  { label: "Quelles sont les nouvelles ?", say: "Quelles sont les grandes nouvelles du jour ?" },
  { label: "Surveille un sujet pour moi", say: "Je veux que tu surveilles un sujet sur le web et que tu me préviennes quand il y a du nouveau. Demande-moi lequel." },
  { label: "Explique-moi les trous noirs", say: "Explique-moi simplement ce qu'est un trou noir." },
  { label: "Un minuteur de dix minutes", say: "Lance un minuteur de dix minutes." },
  { label: "Trace une parabole", say: "Trace la courbe de x² moins 3x plus 1, et commente-la." },
  { label: "Raconte-moi une histoire vraie", say: "Raconte-moi une histoire vraie et étonnante, en une minute." },
  { label: "Quel temps demain ?", say: "Quel temps fera-t-il demain ?" },
  { label: "Regarde ce que je te montre", say: "Ouvre la caméra et dis-moi ce que tu vois." },
  { label: "Interroge-moi", say: "Interroge-moi sur un sujet que je suis en train d'apprendre, une question à la fois. Demande-moi lequel." },
  { label: "Montre ton visage", say: "Montre ton visage" },
  { label: "Retiens quelque chose sur moi", say: "Pose-moi trois questions pour mieux me connaître, une par une, et retiens mes réponses." },
  { label: "Que sais-tu faire ?", say: "Aide" },
];

export async function today(profile: Profile): Promise<Today> {
  const tz = profile.city.tz;
  const current = now(tz);
  const day = dayOf(current);
  const tomorrow = addDays(day, 1);
  const horizon = `${tomorrow}T${hourOf(current)}`;
  const [{ items, silent }, reminders, todo, { protocol, brief, device, state }, running, [talk], measured] = await Promise.all([
    agendaBetween(day, tomorrow, profile, SOON),
    remindersBetween(current, horizon),
    urgentItems(tz),
    db.several("protocol", "brief", "device", "state"),
    clockRunning(),
    db.all("talk", { newest: true, limit: 1, omit: ["lines"] }),
    healthBetween(day, day).catch(() => ({})),
  ]);

  const endOf = (o: Occurrence) => o.end ?? addMinutes(o.start, 30);
  const coming = items.filter((o) => !o.allDay && endOf(o) > current && o.start < horizon);
  const planned = protocol.flatMap((p) => {
    if (!p.active || !p.time) return [];
    const at = [`${day}T${p.time}`, `${tomorrow}T${p.time}`].find((t) => t > current && p.days.includes(weekday(dayOf(t))));
    return at && at < horizon ? [{ name: p.name, at }] : [];
  });
  const telegram = completeTelegram(state.find((s) => s.id === "telegram"));
  const sun = sunTimes(day, profile.city.lat, profile.city.lon, tz);
  const last = [...brief].reverse().find((b) => !b.heard && Date.now() - Date.parse(b.at) < 18 * 3600 * 1000);
  const hour = Number(hourOf(current).slice(0, 2));

  return {
    now: current,
    greeting: `${hour >= 5 && hour < 18 ? "Bonjour" : "Bonsoir"}, ${profile.callMe || profile.name}.`,
    ahead: ahead(coming, items, reminders, todo, current, silent),
    dial: {
      events: coming.map((o) => ({ title: o.title, start: o.start, end: endOf(o), linked: Boolean(o.calendar && !o.google?.editable) })),
      reminders: reminders.map((r) => ({ text: r.text, at: r.at })),
      protocols: planned,
      sun,
    },
    events: items.filter((o) => covers(o, day)),
    reminders: reminders.filter((r) => dayOf(r.at) === day).map(({ id, text, at }) => ({ id, text, at })),
    todo,
    message: last ? { id: last.id, title: last.title, text: last.text, at: last.at } : null,
    suggestions: suggest(hour, day, protocol.map((p) => p.name), talk && Date.now() - Date.parse(talk.end) < 36 * 3600 * 1000 ? talk : null),
    // On a computer without Supabase, nothing can knock: do not nag about it.
    ready: { key: Boolean(geminiKey()), ringing: !databaseVariable() || (running && (device.length > 0 || Boolean(telegram.chat && telegram.alerts))), google: !completeLink(state.find((s) => s.id === "google")).cut, news: state.find((s) => s.id === "nouveautes")?.seen === RELEASES[0].id },
    health: healthInALine(measured, day),
    silent,
  };
}

function ahead(coming: Occurrence[], items: Occurrence[], reminders: { text: string; at: Local }[], todo: { due: string | null }[], current: Local, silent: string[]): string {
  const day = dayOf(current);
  const [first] = coming;
  if (first && first.start <= current) return `En ce moment : ${first.title}, jusqu'à ${clock(hourOf(first.end ?? addMinutes(first.start, 30)))}.`;
  if (first) {
    const wait = minutesBetween(current, first.start);
    const when = dayOf(first.start) === day ? (wait < 180 ? `dans ${duration(wait)}` : `à ${clock(hourOf(first.start))}`) : `demain à ${clock(hourOf(first.start))}`;
    return `${first.title} ${when}${first.place ? `, ${first.place}` : ""}.`;
  }
  if (reminders[0]) return `Rappel à ${clock(hourOf(reminders[0].at))} : ${reminders[0].text}`;
  const whole = items.find((o) => o.allDay && covers(o, day));
  const pressing = todo.filter((i) => i.due && i.due <= addDays(day, 1)).length;
  const calm = whole ? `Aujourd'hui : ${whole.title}.` : silent.length ? "L'agenda n'a pas pu être lu en entier." : "Rien à l'agenda d'ici demain.";
  return pressing ? `${calm} ${plural(pressing, "chose presse", "choses pressent")}.` : calm;
}

function suggest(hour: number, day: string, protocols: string[], last: { id: string; title: string } | null): Suggestion[] {
  const out: Suggestion[] = [];
  if (last?.title) out.push({ label: `Reprendre : ${clip(last.title, 34)}`, say: `(Reprenons notre conversation « ${last.title} ». Rappelle en une phrase où nous en étions, puis continue.)`, resume: last.id });
  const run = (name: string, label: string) => protocols.includes(name) && out.push({ label, say: `Lance le protocole « ${name} ».` });
  if (hour >= 5 && hour < 11) run("Matin", "Fais-moi le point du matin");
  else if (hour >= 18 || hour < 2) run("Soir", "Faisons le point sur la journée");
  else run("Concentration", "Aide-moi à me concentrer");
  // The others change with the hours, so that Delta's abilities are discovered one by one.
  const turn = Math.floor(Date.parse(`${day}T00:00Z`) / 86400000) * 4 + Math.floor(hour / 6);
  for (let i = 0; out.length < 3; i++) out.push(IDEAS[(turn * 2 + i) % IDEAS.length]);
  return out;
}

/** The next time a protocol will run by itself. */
export function nextRun(p: { time: string | null; days: number[]; active: boolean }, current: Local): Local | null {
  if (!p.time || !p.active) return null;
  for (let i = 0; i < 8; i++) {
    const at = `${addDays(dayOf(current), i)}T${p.time}`;
    if (at > current && p.days.includes(weekday(dayOf(at)))) return at;
  }
  return null;
}

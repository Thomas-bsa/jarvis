import { capital, clip } from "./text";
import { addDays, addMinutes, clock, daysBetween, duration, hourOf, longDay, nearDay, weekday } from "./time";
import type { Day, Local } from "./types";

// Health, kept day by day. Everything is optional: a watch measures one thing, a phone
// another. A night belongs to the day it ends on.

export const STAGES = ["eveil", "reve", "leger", "profond"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_WORDS: Record<Stage, string> = { eveil: "éveil", reve: "paradoxal", leger: "léger", profond: "profond" };

export interface Night {
  start: Local;
  end: Local;
  /** Minutes. */
  asleep: number;
  awake: number;
  /** Each stage in turn, and the minute of the night when it ends. Empty when nothing tells them apart. */
  stages: [Stage, number][];
}

export interface Sport {
  name: string;
  start: Local;
  minutes: number;
  /** Metres. */
  distance: number | null;
  kcal: number | null;
  bpm: number | null;
}

export interface HealthDay {
  night?: Night;
  /** Minutes slept outside the night. */
  nap?: number;
  steps?: number;
  /** Metres. */
  distance?: number;
  floors?: number;
  /** Minutes spent with the heart working, as Google counts them. */
  zone?: number;
  kcal?: number;
  sports?: Sport[];
  rest?: number;
  hrv?: number;
  spo2?: number;
  breath?: number;
  vo2?: number;
  weight?: number;
}
export type HealthDays = Record<Day, HealthDay>;

/** What was read replaces what was known, field by field; what could not be read stays. */
export function mergeDays(known: HealthDays, read: { fields: readonly (keyof HealthDay)[]; days: HealthDays }[], from: Day, to: Day): HealthDays {
  const out = { ...known };
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const d: HealthDay = { ...known[day] };
    for (const { fields, days } of read) {
      for (const f of fields) delete d[f];
      Object.assign(d, days[day]);
    }
    if (Object.keys(d).length) out[day] = d;
    else delete out[day];
  }
  return out;
}

// ---------- Measures ----------

const written = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
export const figure = (n: number) => written.format(n);

export type Measure = "sommeil" | "pas" | "distance" | "etages" | "actif" | "kcal" | "repos" | "vfc" | "spo2" | "souffle" | "vo2" | "poids";

interface Meaning {
  label: string;
  of(d: HealthDay): number | undefined;
  say(n: number): string;
  /** It grows until midnight: today is not finished. */
  grows?: boolean;
  /** An average is said to the nearest: nobody walks "8 518 steps a day". */
  nearest?: number;
}

const round = (n: number) => Math.round(n);

export const MEASURES: Record<Measure, Meaning> = {
  sommeil: { label: "Sommeil", of: (d) => d.night?.asleep, say: (n) => duration(n) },
  pas: { label: "Pas", of: (d) => d.steps, say: (n) => `${figure(round(n))} pas`, grows: true, nearest: 100 },
  distance: { label: "Distance", of: (d) => d.distance, say: (n) => `${figure(n / 1000)} km`, grows: true },
  etages: { label: "Étages", of: (d) => d.floors, say: (n) => `${figure(round(n))} étages`, grows: true },
  actif: { label: "En zone active", of: (d) => d.zone, say: (n) => `${figure(round(n))} min`, grows: true },
  kcal: { label: "Énergie", of: (d) => d.kcal, say: (n) => `${figure(round(n))} kcal`, grows: true, nearest: 10 },
  repos: { label: "Cœur au repos", of: (d) => d.rest, say: (n) => `${round(n)} bpm` },
  vfc: { label: "Variabilité cardiaque", of: (d) => d.hrv, say: (n) => `${round(n)} ms` },
  spo2: { label: "Oxygène du sang", of: (d) => d.spo2, say: (n) => `${figure(n)} %` },
  souffle: { label: "Respiration", of: (d) => d.breath, say: (n) => `${figure(n)} par minute` },
  vo2: { label: "VO2 max", of: (d) => d.vo2, say: (n) => figure(n) },
  poids: { label: "Poids", of: (d) => d.weight, say: (n) => `${figure(n)} kg` },
};

export interface Point {
  day: Day;
  value: number;
}

export function series(days: HealthDays, measure: Measure, from: Day, to: Day): Point[] {
  const { of } = MEASURES[measure];
  return Object.keys(days)
    .filter((day) => day >= from && day <= to)
    .sort()
    .flatMap((day) => {
      const value = of(days[day]);
      return value === undefined ? [] : [{ day, value }];
    });
}

/** The average of the finished days, or null with less than `least` of them. */
export function average(days: HealthDays, measure: Measure, from: Day, to: Day, today: Day, least = 1): number | null {
  const all = series(days, measure, from, to).filter((p) => !(MEASURES[measure].grows && p.day >= today));
  return all.length >= least ? all.reduce((sum, p) => sum + p.value, 0) / all.length : null;
}

/** What is usual for the owner: the four weeks before that day. */
export const usual = (days: HealthDays, measure: Measure, day: Day) => average(days, measure, addDays(day, -28), addDays(day, -1), day, 5);

export function sayMean(measure: Measure, value: number): string {
  const { say, nearest = 0 } = MEASURES[measure];
  return say(value > nearest * 5 && nearest ? Math.round(value / nearest) * nearest : value);
}

export const lastWith = (days: HealthDays, measure: Measure): Point | null => {
  const day = Object.keys(days).sort().reverse().find((d) => MEASURES[measure].of(days[d]) !== undefined);
  return day ? { day, value: MEASURES[measure].of(days[day])! } : null;
};

export function minutesIn(night: Night, stage: Stage): number {
  let from = 0;
  let sum = 0;
  for (const [s, until] of night.stages) {
    if (s === stage) sum += until - from;
    from = until;
  }
  return sum;
}

// ---------- In words ----------

export const TOPICS = ["tout", "sommeil", "activite", "coeur", "sport", "poids"] as const;
export type Topic = (typeof TOPICS)[number];

const ABOUT: Record<Topic, Measure[]> = {
  tout: ["sommeil", "pas", "actif", "repos", "vfc", "poids"],
  sommeil: ["sommeil", "spo2", "souffle"],
  activite: ["pas", "distance", "etages", "actif", "kcal"],
  coeur: ["repos", "vfc", "vo2"],
  sport: ["actif", "vo2"],
  poids: ["poids"],
};

export function sayNight(n: Night): string {
  const stages = n.stages.length ? ` (${(["profond", "reve", "leger"] as const).map((s) => `${STAGE_WORDS[s]} ${duration(minutesIn(n, s))}`).join(", ")}, éveils ${duration(n.awake)})` : "";
  return `${duration(n.asleep)} de sommeil, de ${clock(hourOf(n.start))} à ${clock(hourOf(n.end))}${stages}`;
}

export const saySport = (s: Sport) =>
  `${s.name} à ${clock(hourOf(s.start))}, ${duration(s.minutes)}${s.distance ? `, ${MEASURES.distance.say(s.distance)}` : ""}${s.bpm ? `, cœur à ${s.bpm} en moyenne` : ""}`;

/** One measure after its name: "cœur au repos 56 bpm", but "8 432 pas". */
const named = (m: Measure, said: string) => (m === "pas" || m === "etages" ? said : `${m === "vo2" ? MEASURES[m].label : MEASURES[m].label.charAt(0).toLowerCase() + MEASURES[m].label.slice(1)} ${said}`);
const say = (m: Measure, v: number) => named(m, MEASURES[m].say(v));
const mean = (m: Measure, v: number) => named(m, sayMean(m, v));

function sayDay(d: HealthDay, about: Topic): string {
  const parts: string[] = [];
  if (d.night && ABOUT[about].includes("sommeil")) parts.push(sayNight(d.night));
  if (d.nap && ABOUT[about].includes("sommeil")) parts.push(`sieste ${duration(d.nap)}`);
  for (const m of ABOUT[about]) {
    const v = MEASURES[m].of(d);
    if (m !== "sommeil" && v !== undefined) parts.push(say(m, v));
  }
  if (d.sports && (about === "tout" || about === "activite" || about === "sport")) parts.push(...d.sports.map(saySport));
  return parts.join(" ; ");
}

/** The answer to "how have I been sleeping?": the days one by one, or the weeks when there are many. */
export function tellHealth(days: HealthDays, from: Day, to: Day, today: Day, about: Topic): string {
  const measures = ABOUT[about];
  const lines: string[] = [];
  const span = daysBetween(from, to) + 1;
  if (span <= 10) {
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const said = days[day] ? sayDay(days[day], about) : "";
      if (said) lines.push(`- ${nearDay(day, today)} (${day})${day === today ? ", en cours" : ""} : ${said}`);
    }
  } else {
    for (let monday = addDays(from, 1 - weekday(from)); monday <= to; monday = addDays(monday, 7)) {
      const [a, b] = [monday < from ? from : monday, addDays(monday, 6) > to ? to : addDays(monday, 6)];
      const said = measures.flatMap((m) => {
        const v = average(days, m, a, b, today);
        return v === null ? [] : [mean(m, v)];
      });
      const sports = sportsBetween(days, a, b);
      if (sports.length && (about === "sport" || about === "activite" || about === "tout")) said.push(sumSports(sports));
      if (said.length) lines.push(`- semaine du ${longDay(monday, today)} : ${said.join(", ")}`);
    }
  }
  if (!lines.length) return "";
  if (span > 1) {
    const before = [addDays(from, -span), addDays(from, -1)] as const;
    const means = measures.flatMap((m) => {
      const v = average(days, m, from, to, today, 2);
      if (v === null) return [];
      const past = average(days, m, ...before, today, Math.min(5, span));
      return [`${mean(m, v)}${past === null ? "" : ` (période d'avant : ${sayMean(m, past)})`}`];
    });
    if (means.length) lines.push(`En moyenne par jour : ${means.join(", ")}.`);
    const nights = series(days, "sommeil", from, to);
    if (measures.includes("sommeil") && nights.length > 3) {
      const [least, most] = extremes(nights);
      lines.push(`Nuit la plus courte : ${duration(least.value)} (${nearDay(least.day, today)}) ; la plus longue : ${duration(most.value)} (${nearDay(most.day, today)}).`);
    }
    const walked = series(days, "pas", from, to).filter((p) => p.day < today);
    if (measures.includes("pas") && walked.length > 3) {
      const [least, most] = extremes(walked);
      lines.push(`Journée la plus active : ${MEASURES.pas.say(most.value)} (${nearDay(most.day, today)}) ; la plus calme : ${MEASURES.pas.say(least.value)} (${nearDay(least.day, today)}).`);
    }
  } else {
    const habits = measures.flatMap((m) => {
      const v = usual(days, m, from);
      return v === null ? [] : [mean(m, v)];
    });
    if (habits.length) lines.push(`D'habitude (quatre semaines d'avant) : ${habits.join(", ")}.`);
  }
  return lines.join("\n");
}

const extremes = (points: Point[]): [Point, Point] => {
  const sorted = [...points].sort((a, b) => a.value - b.value);
  return [sorted[0], sorted[sorted.length - 1]];
};

export const sportsBetween = (days: HealthDays, from: Day, to: Day): Sport[] =>
  Object.keys(days)
    .filter((day) => day >= from && day <= to)
    .sort()
    .flatMap((day) => days[day].sports ?? []);

const sumSports = (sports: Sport[]) =>
  `${sports.length} séance${sports.length > 1 ? "s" : ""} de sport (${duration(sports.reduce((n, s) => n + s.minutes, 0))} : ${clip([...new Set(sports.map((s) => s.name.toLowerCase()))].join(", "), 80)})`;

/** What Delta should have in mind before the first word: a few lines, compared with what is usual. */
export function healthInBrief(days: HealthDays, today: Day): string {
  const compared = (m: Measure, day: Day) => {
    const v = MEASURES[m].of(days[day] ?? {});
    if (v === undefined) return null;
    const habit = usual(days, m, day);
    return `${say(m, v)}${habit === null ? "" : ` (d'habitude ${sayMean(m, habit)})`}`;
  };
  const lines: string[] = [];
  const night = days[today]?.night;
  const habit = usual(days, "sommeil", today);
  if (night) lines.push(`Cette nuit : ${sayNight(night)}${habit === null ? "" : `, d'habitude ${duration(habit)}`}.`);
  const yesterday = addDays(today, -1);
  const past = [compared("pas", yesterday), compared("actif", yesterday), ...(days[yesterday]?.sports ?? []).slice(0, 3).map(saySport)].filter(Boolean);
  if (past.length) lines.push(`Hier : ${past.join(" ; ")}.`);
  const now = [days[today]?.steps ? MEASURES.pas.say(days[today].steps) : null, compared("repos", today), compared("vfc", today), ...(days[today]?.sports ?? []).slice(0, 3).map(saySport)].filter(Boolean);
  if (now.length) lines.push(`Aujourd'hui : ${now.join(" ; ")}.`);
  const weight = lastWith(days, "poids");
  if (weight && daysBetween(weight.day, today) <= 30) lines.push(`Poids : ${MEASURES.poids.say(weight.value)} (${nearDay(weight.day, today)}).`);
  return lines.map(capital).join("\n");
}

/** One line for the page of the day. */
export function healthInALine(days: HealthDays, today: Day): string {
  const d = days[today] ?? {};
  return [d.night && `${duration(d.night.asleep)} de sommeil`, d.steps !== undefined && MEASURES.pas.say(d.steps), d.rest !== undefined && `cœur au repos ${MEASURES.repos.say(d.rest)}`].filter(Boolean).join(" · ");
}

/** The nights without their detail, except the last one: what a screen needs. */
export function lighter(days: HealthDays): HealthDays {
  const last = lastWith(days, "sommeil")?.day;
  return Object.fromEntries(Object.entries(days).map(([day, d]) => [day, d.night && day !== last ? { ...d, night: { ...d.night, stages: [] } } : d]));
}

/** The time at which a minute of the night falls. */
export const inNight = (n: Night, minute: number): Local => addMinutes(n.start, minute);

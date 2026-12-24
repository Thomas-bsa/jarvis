import type { HealthDay, HealthDays, Night, Sport, Stage } from "./health";
import type { Day, Local } from "./types";
import { addDays, dayOf } from "./time";

// Google Health on one side, Delta's days on the other. Google tells the time on the wrist
// (civil time), so a night spent abroad keeps its own hours.

interface Civil {
  date?: { year?: number; month?: number; day?: number };
  time?: { hours?: number; minutes?: number };
}
interface Interval {
  startTime?: string;
  endTime?: string;
  startUtcOffset?: string;
  endUtcOffset?: string;
  civilStartTime?: Civil;
  civilEndTime?: Civil;
}
interface GoogleSleep {
  interval?: Interval;
  stages?: { type?: string; startTime?: string; endTime?: string }[];
  summary?: { minutesAsleep?: string; minutesAwake?: string };
  metadata?: { nap?: boolean; mainSleep?: boolean };
}
interface GoogleExercise {
  interval?: Interval;
  exerciseType?: string;
  displayName?: string;
  activeDuration?: string;
  metricsSummary?: { caloriesKcal?: number; distanceMillimeters?: number; averageHeartRateBeatsPerMinute?: string };
}
type Values = Record<string, unknown>;
export type GooglePoint = Record<string, unknown>;

/** Whole numbers arrive as text. */
const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" && v ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};
const some = (v: unknown, digits = 0): number | undefined => {
  const n = num(v);
  return n ? Math.round(n * 10 ** digits) / 10 ** digits || undefined : undefined;
};
const sum = (...all: unknown[]) => some(all.reduce<number>((total, v) => total + (num(v) ?? 0), 0));
const seconds = (v?: string) => (v ? parseFloat(v) || 0 : 0);
const two = (n = 0) => String(n).padStart(2, "0");

const dayFrom = (d: Civil["date"]): Day | null => (d?.year && d.month && d.day ? `${d.year}-${two(d.month)}-${two(d.day)}` : null);

function local(civil: Civil | undefined, instant: string | undefined, offset: string | undefined): Local | null {
  const day = dayFrom(civil?.date);
  if (day) return `${day}T${two(civil?.time?.hours)}:${two(civil?.time?.minutes)}`;
  const t = Date.parse(instant ?? "");
  return Number.isNaN(t) ? null : new Date(t + seconds(offset) * 1000).toISOString().slice(0, 16);
}

// ---------- Sleep ----------

const STAGE: Record<string, Stage> = { AWAKE: "eveil", REM: "reve", LIGHT: "leger", DEEP: "profond" };

function nightOf({ interval: i = {}, stages = [], summary = {} }: GoogleSleep): Night | null {
  const start = local(i.civilStartTime, i.startTime, i.startUtcOffset);
  const end = local(i.civilEndTime, i.endTime, i.endUtcOffset);
  const begun = Date.parse(i.startTime ?? "");
  const length = Math.round((Date.parse(i.endTime ?? "") - begun) / 60000);
  if (!start || !end || end <= start || !(length > 0)) return null;
  const steps: [Stage, number][] = [];
  // Older trackers only know "asleep" and "restless": that is not a picture of the night.
  if (stages.some((s) => /REM|LIGHT|DEEP/.test(s.type ?? ""))) {
    for (const s of [...stages].sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? ""))) {
      const stage = STAGE[s.type ?? ""];
      const until = Math.min(length, Math.round((Date.parse(s.endTime ?? "") - begun) / 60000));
      const last = steps[steps.length - 1];
      if (!stage || !(until > (last?.[1] ?? 0))) continue;
      if (last?.[0] === stage) last[1] = until;
      else steps.push([stage, until]);
    }
  }
  const awake = num(summary.minutesAwake) ?? steps.reduce((n, [s, until], k) => n + (s === "eveil" ? until - (steps[k - 1]?.[1] ?? 0) : 0), 0);
  return { start, end, asleep: Math.round(num(summary.minutesAsleep) ?? length - awake), awake: Math.round(awake), stages: steps };
}

export function sleepDays(points: GooglePoint[]): HealthDays {
  const found = new Map<Day, { night: Night; nap: boolean; main: boolean }[]>();
  for (const p of points) {
    const s = (p.sleep ?? {}) as GoogleSleep;
    const night = nightOf(s);
    if (!night?.asleep) continue;
    const day = dayOf(night.end);
    found.set(day, [...(found.get(day) ?? []), { night, nap: Boolean(s.metadata?.nap), main: Boolean(s.metadata?.mainSleep) }]);
  }
  const out: HealthDays = {};
  for (const [day, all] of found) {
    const nights = all.filter((x) => !x.nap).sort((a, b) => Number(b.main) - Number(a.main) || b.night.asleep - a.night.asleep);
    const rest = all.reduce((n, x) => n + (x === nights[0] ? 0 : x.night.asleep), 0);
    out[day] = { ...(nights[0] ? { night: nights[0].night } : {}), ...(rest ? { nap: rest } : {}) };
  }
  return out;
}

// ---------- Sport ----------

const SPORTS: Record<string, string> = {
  WALKING: "Marche", POWER_WALKING: "Marche rapide", NORDIC_WALKING: "Marche nordique", TREADMILL_WALK: "Marche sur tapis", INCLINE_WALK: "Marche en côte", DOG_WALKING: "Promenade du chien", STROLLER_WALK: "Promenade", HIKING: "Randonnée",
  RUNNING: "Course à pied", TREADMILL: "Tapis de course", TRAIL_RUN: "Trail", TRACK_RUN: "Course sur piste", INCLINE_RUN: "Course en côte", ULTRA_RUNNING: "Ultra-trail",
  BIKING: "Vélo", OUTDOOR_BIKE: "Vélo", MOUNTAIN_BIKE: "VTT", GRAVEL_BIKING: "Gravel", ELECTRIC_BIKE: "Vélo électrique", STATIONARY_BIKE: "Vélo d'appartement", SPINNING: "Spinning",
  SWIMMING: "Natation", SWIMMING_POOL: "Natation", SWIMMING_OPEN_WATER: "Nage en eau libre", WATER_AEROBICS: "Aquagym",
  STRENGTH_TRAINING: "Musculation", WEIGHTS: "Musculation", FREE_WEIGHTS: "Musculation", WEIGHT_MACHINES: "Musculation", WEIGHTLIFTING: "Haltérophilie", FUNCTIONAL_STRENGTH_TRAINING: "Renforcement", CORE_TRAINING: "Gainage", BODY_WEIGHT: "Poids du corps", CALISTHENICS: "Callisthénie",
  CIRCUIT_TRAINING: "Circuit training", INTERVAL_WORKOUT: "Fractionné", HIIT: "HIIT", CROSSFIT: "CrossFit", AEROBIC_WORKOUT: "Aérobic", CARDIO_WORKOUT: "Cardio", ELLIPTICAL: "Vélo elliptique", STAIRCLIMBER: "Escaliers", ROWING_MACHINE: "Rameur", JUMPING_ROPE: "Corde à sauter",
  YOGA: "Yoga", PILATES: "Pilates", STRETCHING: "Étirements", MEDITATE: "Méditation", TAI_CHI: "Taï-chi", GYMNASTICS: "Gymnastique", DANCING: "Danse", ZUMBA: "Zumba",
  BOXING: "Boxe", KICKBOXING: "Kickboxing", MARTIAL_ARTS: "Arts martiaux", JUDO: "Judo", KARATE: "Karaté", TAEKWONDO: "Taekwondo", FENCING: "Escrime",
  TENNIS: "Tennis", PADEL: "Padel", BADMINTON: "Badminton", SQUASH: "Squash", TABLE_TENNIS: "Tennis de table", PETANQUE: "Pétanque", GOLF: "Golf",
  SOCCER: "Football", FUTSAL: "Futsal", FOOTBALL_AMERICAN: "Football américain", RUGBY: "Rugby", BASKETBALL: "Basket", HANDBALL: "Handball", VOLLEYBALL: "Volley", VOLLEYBALL_BEACH: "Beach-volley", HOCKEY: "Hockey",
  CLIMBING: "Escalade", ROCK_CLIMBING: "Escalade", INDOOR_CLIMBING: "Escalade", BOULDERING: "Bloc", MOUNTAINEERING: "Alpinisme",
  SKIING: "Ski", DOWNHILL_SKI: "Ski", CROSS_COUNTRY_SKI: "Ski de fond", BACKCOUNTRY_SKIING: "Ski de randonnée", SNOWBOARDING: "Snowboard", SNOWSHOEING: "Raquettes", ICE_SKATING: "Patin à glace", SKATING: "Patinage", ROLLERBLADING: "Roller", ROLLER_SKATING: "Roller", SKATEBOARDING: "Skate",
  ROWING: "Aviron", KAYAKING: "Kayak", CANOEING: "Canoë", PADDLEBOARDING: "Paddle", SURFING: "Surf", SAILING: "Voile", WINDSURFING: "Planche à voile", KITESURFING: "Kitesurf", SCUBA_DIVING: "Plongée",
  HORSEBACK_RIDING: "Équitation", EQUESTRIAN_SPORTS: "Équitation", GARDENING: "Jardinage", TRIATHLON: "Triathlon",
};

export function sportDays(points: GooglePoint[]): HealthDays {
  const out: HealthDays = {};
  for (const p of points) {
    const { interval: i = {}, exerciseType = "", displayName, activeDuration, metricsSummary: m = {} } = (p.exercise ?? {}) as GoogleExercise;
    const start = local(i.civilStartTime, i.startTime, i.startUtcOffset);
    const minutes = Math.round((seconds(activeDuration) || (Date.parse(i.endTime ?? "") - Date.parse(i.startTime ?? "")) / 1000) / 60);
    if (!start || !(minutes > 0)) continue;
    const sport: Sport = {
      name: SPORTS[exerciseType] ?? (displayName?.trim() || "Sport"),
      start,
      minutes,
      distance: some((num(m.distanceMillimeters) ?? 0) / 1000) ?? null,
      kcal: some(m.caloriesKcal) ?? null,
      bpm: some(m.averageHeartRateBeatsPerMinute) ?? null,
    };
    const day = (out[dayOf(start)] ??= { sports: [] });
    day.sports = [...day.sports!, sport].sort((a, b) => a.start.localeCompare(b.start));
  }
  return out;
}

// ---------- Everything Delta asks for ----------

export interface Source {
  /** As it is written in Google's addresses. */
  type: string;
  /** The box to tick on Google's page. */
  box: "sleep" | "activity_and_fitness" | "health_metrics_and_measurements";
  fields: (keyof HealthDay)[];
  /** Most days in one question when Google adds a day up itself; absent when it gives single points. */
  sums?: number;
  /** For single points: the period, in Google's own words. */
  filter?(from: Day, to: Day): string;
  size?: number;
  read(points: GooglePoint[]): HealthDays;
}

const between = (field: string) => (from: Day, to: Day) => `${field} >= "${from}" AND ${field} < "${addDays(to, 1)}"`;

/** One value for a day, unless there is none: Google leaves such days out, or says zero. */
const kept = (day: Day | null, d: HealthDay): HealthDays => (day && Object.values(d).some((v) => v !== undefined) ? { [day]: d } : {});

const added = (type: string, box: Source["box"], sums: number, field: keyof HealthDay, key: string, read: (v: Values) => number | undefined): Source => ({
  type, box, sums, fields: [field],
  read: (points) => Object.assign({}, ...points.map((p) => kept(dayFrom((p.civilStartTime as Civil | undefined)?.date), { [field]: read((p[key] ?? {}) as Values) }))) as HealthDays,
});

const daily = (type: string, box: Source["box"], field: keyof HealthDay, key: string, read: (v: Values) => number | undefined): Source => ({
  type, box, fields: [field],
  filter: between(`${type.replace(/-/g, "_")}.date`),
  size: 200,
  read: (points) =>
    Object.assign(
      {},
      ...points.map((p) => {
        const v = (p[key] ?? {}) as Values;
        return kept(dayFrom(v.date as Civil["date"]), { [field]: read(v) });
      })
    ) as HealthDays,
});

const MOVES = "activity_and_fitness";
const BODY = "health_metrics_and_measurements";

export const SOURCES: Source[] = [
  { type: "sleep", box: "sleep", fields: ["night", "nap"], filter: between("sleep.interval.civil_end_time"), size: 25, read: sleepDays },
  { type: "exercise", box: MOVES, fields: ["sports"], filter: between("exercise.interval.civil_start_time"), size: 25, read: sportDays },
  added("steps", MOVES, 90, "steps", "steps", (v) => some(v.countSum)),
  added("distance", MOVES, 90, "distance", "distance", (v) => some((num(v.millimetersSum) ?? 0) / 1000)),
  added("floors", MOVES, 90, "floors", "floors", (v) => some(v.countSum)),
  added("active-zone-minutes", MOVES, 90, "zone", "activeZoneMinutes", (v) => sum(v.sumInFatBurnHeartZone, v.sumInCardioHeartZone, v.sumInPeakHeartZone)),
  added("total-calories", MOVES, 14, "kcal", "totalCalories", (v) => some(v.kcalSum)),
  added("weight", BODY, 90, "weight", "weight", (v) => some((num(v.weightGramsAvg) ?? 0) / 1000, 1)),
  daily("daily-resting-heart-rate", BODY, "rest", "dailyRestingHeartRate", (v) => some(v.beatsPerMinute)),
  daily("daily-heart-rate-variability", BODY, "hrv", "dailyHeartRateVariability", (v) => some(v.averageHeartRateVariabilityMilliseconds)),
  daily("daily-oxygen-saturation", BODY, "spo2", "dailyOxygenSaturation", (v) => some(v.averagePercentage, 1)),
  daily("daily-respiratory-rate", BODY, "breath", "dailyRespiratoryRate", (v) => some(v.breathsPerMinute, 1)),
  daily("daily-vo2-max", BODY, "vo2", "dailyVo2Max", (v) => some(v.vo2Max, 1)),
];

const civil = (day: Day) => {
  const [year, month, date] = day.split("-").map(Number);
  return { date: { year, month, day: date } };
};

/** The question that asks Google to add up each day by itself. */
export const sumsQuestion = (from: Day, to: Day) => ({ range: { start: civil(from), end: civil(addDays(to, 1)) }, windowSizeDays: 1 });

/** A period in pieces that Google accepts, the most recent first. */
export function pieces(from: Day, to: Day, most: number): [Day, Day][] {
  const out: [Day, Day][] = [];
  for (let end = to; end >= from; end = addDays(end, -most)) {
    const start = addDays(end, 1 - most);
    out.push([start < from ? from : start, end]);
  }
  return out;
}

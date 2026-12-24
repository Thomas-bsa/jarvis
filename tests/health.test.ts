import assert from "node:assert/strict";
import { test } from "node:test";
import { SOURCES, pieces, sleepDays, sportDays, sumsQuestion, type GooglePoint } from "@/core/ghealth";
import { average, healthInALine, healthInBrief, lighter, mergeDays, minutesIn, series, tellHealth, usual, type HealthDays } from "@/core/health";
import { addDays } from "@/core/time";

const source = (type: string) => SOURCES.find((s) => s.type === type)!;
const civil = (day: string, hm = "00:00") => {
  const [year, month, d] = day.split("-").map(Number);
  const [hours, minutes] = hm.split(":").map(Number);
  // Google leaves zeros out.
  return { date: { year, month, day: d }, time: { ...(hours ? { hours } : {}), ...(minutes ? { minutes } : {}) } };
};
const stage = (type: string, from: string, to: string) => ({ type, startTime: from, endTime: to });

const NIGHT: GooglePoint = {
  dataPointName: "users/1/dataTypes/sleep/dataPoints/9",
  sleep: {
    interval: { startTime: "2026-12-23T22:40:00Z", endTime: "2026-12-24T06:15:00Z", startUtcOffset: "3600s", endUtcOffset: "3600s", civilStartTime: civil("2026-12-23", "23:40"), civilEndTime: civil("2026-12-24", "07:15") },
    type: "STAGES",
    stages: [
      stage("LIGHT", "2026-12-23T22:50:00Z", "2026-12-23T23:30:00Z"),
      stage("AWAKE", "2026-12-23T22:40:00Z", "2026-12-23T22:50:00Z"),
      stage("DEEP", "2026-12-23T23:30:00Z", "2026-12-24T01:00:00Z"),
      stage("LIGHT", "2026-12-24T01:00:00Z", "2026-12-24T01:00:20Z"),
      stage("REM", "2026-12-24T01:00:20Z", "2026-12-24T02:45:00Z"),
      stage("LIGHT", "2026-12-24T02:45:00Z", "2026-12-24T06:15:00Z"),
    ],
    summary: { minutesAsleep: "445", minutesAwake: "10", minutesInSleepPeriod: "455" },
    metadata: { processed: true, mainSleep: true },
  },
};
const NAP: GooglePoint = {
  sleep: { interval: { startTime: "2026-12-24T13:00:00Z", endTime: "2026-12-24T13:25:00Z", startUtcOffset: "3600s", endUtcOffset: "3600s" }, type: "CLASSIC", stages: [stage("ASLEEP", "2026-12-24T13:00:00Z", "2026-12-24T13:25:00Z")], metadata: { nap: true } },
};

test("une nuit : l'heure au poignet, les phases bout à bout, la sieste à part", () => {
  const days = sleepDays([NAP, NIGHT]);
  assert.deepEqual(Object.keys(days), ["2026-12-24"]);
  const { night, nap } = days["2026-12-24"];
  assert.equal(nap, 25);
  assert.deepEqual([night!.start, night!.end, night!.asleep, night!.awake], ["2026-12-23T23:40", "2026-12-24T07:15", 445, 10]);
  assert.deepEqual(night!.stages, [["eveil", 10], ["leger", 50], ["profond", 140], ["reve", 245], ["leger", 455]]);
  assert.deepEqual([minutesIn(night!, "profond"), minutesIn(night!, "reve"), minutesIn(night!, "leger"), minutesIn(night!, "eveil")], [90, 105, 250, 10]);
});

test("un bracelet sans phases, sans résumé, sans heure civile", () => {
  const days = sleepDays([{ sleep: { interval: { startTime: "2026-06-01T21:30:00Z", endTime: "2026-06-02T05:00:00Z", startUtcOffset: "7200s", endUtcOffset: "7200s" }, stages: [stage("ASLEEP", "2026-06-01T21:30:00Z", "2026-06-02T05:00:00Z")] } }]);
  assert.deepEqual(days, { "2026-06-02": { night: { start: "2026-06-01T23:30", end: "2026-06-02T07:00", asleep: 450, awake: 0, stages: [] } } });
  assert.deepEqual(sleepDays([NAP]), { "2026-12-24": { nap: 25 } });
  assert.deepEqual(sleepDays([{}, { sleep: {} }]), {});
});

test("le sport : nom français, durée active, distance en mètres", () => {
  const run = (start: string, extra: object): GooglePoint => ({
    exercise: { interval: { startTime: `${start}:00Z`, endTime: "2026-12-24T18:00:00Z", civilStartTime: civil(start.slice(0, 10), start.slice(11)) }, exerciseType: "RUNNING", displayName: "Run", activeDuration: "1950s", metricsSummary: { distanceMillimeters: 5412000.4, averageHeartRateBeatsPerMinute: "148", caloriesKcal: 412.6 }, ...extra },
  });
  assert.deepEqual(sportDays([run("2026-12-24T17:20", { exerciseType: "OTHER", displayName: "Chasse au trésor", metricsSummary: {} }), run("2026-12-24T07:05", {})]), {
    "2026-12-24": {
      sports: [
        { name: "Course à pied", start: "2026-12-24T07:05", minutes: 33, distance: 5412, kcal: 413, bpm: 148 },
        { name: "Chasse au trésor", start: "2026-12-24T17:20", minutes: 33, distance: null, kcal: null, bpm: null },
      ],
    },
  });
});

test("les totaux du jour et les mesures quotidiennes ; un zéro n'est pas une mesure", () => {
  const at = (day: string) => ({ civilStartTime: civil(day), civilEndTime: civil(addDays(day, 1)) });
  assert.deepEqual(source("steps").read([{ ...at("2026-12-23"), steps: { countSum: "8432" } }, { ...at("2026-12-24"), steps: { countSum: "0" } }, at("2026-12-22")]), { "2026-12-23": { steps: 8432 } });
  assert.deepEqual(source("active-zone-minutes").read([{ ...at("2026-12-23"), activeZoneMinutes: { sumInFatBurnHeartZone: "20", sumInCardioHeartZone: "14" } }]), { "2026-12-23": { zone: 34 } });
  assert.deepEqual(source("weight").read([{ ...at("2026-12-23"), weight: { weightGramsAvg: 71250.4 } }]), { "2026-12-23": { weight: 71.3 } });
  assert.deepEqual(source("daily-resting-heart-rate").read([{ dailyRestingHeartRate: { date: civil("2026-12-24").date, beatsPerMinute: "56" } }]), { "2026-12-24": { rest: 56 } });
  assert.deepEqual(source("daily-vo2-max").read([{ dailyVo2Max: { date: civil("2026-12-24").date, vo2Max: 44.26 } }]), { "2026-12-24": { vo2: 44.3 } });
});

test("les questions posées à Google", () => {
  assert.equal(source("sleep").filter!("2026-12-20", "2026-12-24"), 'sleep.interval.civil_end_time >= "2026-12-20" AND sleep.interval.civil_end_time < "2026-12-25"');
  assert.equal(source("daily-heart-rate-variability").filter!("2026-12-31", "2026-12-31"), 'daily_heart_rate_variability.date >= "2026-12-31" AND daily_heart_rate_variability.date < "2027-01-01"');
  assert.deepEqual(sumsQuestion("2026-12-20", "2026-12-31"), { range: { start: { date: { year: 2026, month: 12, day: 20 } }, end: { date: { year: 2027, month: 1, day: 1 } } }, windowSizeDays: 1 });
  assert.deepEqual(pieces("2026-12-01", "2026-12-30", 14), [["2026-12-17", "2026-12-30"], ["2026-12-03", "2026-12-16"], ["2026-12-01", "2026-12-02"]]);
  assert.equal(pieces("2026-09-26", "2026-12-24", 90).length, 1);
});

test("mettre à jour : ce qui a été lu remplace, le reste demeure", () => {
  const known: HealthDays = { "2026-12-20": { steps: 5 }, "2026-12-22": { steps: 100, rest: 60 }, "2026-12-23": { sports: [] } };
  const next = mergeDays(known, [{ fields: ["steps"], days: { "2026-12-22": { steps: 900 }, "2026-12-24": { steps: 10 } } }, { fields: ["sports"], days: {} }], "2026-12-21", "2026-12-24");
  assert.deepEqual(next, { "2026-12-20": { steps: 5 }, "2026-12-22": { steps: 900, rest: 60 }, "2026-12-24": { steps: 10 } });
  assert.deepEqual(known["2026-12-22"], { steps: 100, rest: 60 });
});

const today = "2026-12-24";
const month: HealthDays = Object.fromEntries(
  Array.from({ length: 40 }, (_, i) => {
    const day = addDays(today, -i);
    return [day, { night: { start: `${addDays(day, -1)}T23:30`, end: `${day}T07:00`, asleep: 420 - (i % 2) * 20, awake: 20, stages: [] }, steps: i ? 8000 + (i % 3) * 500 : 1200, rest: 56 + (i % 2) }];
  })
);
month[addDays(today, -1)].sports = [{ name: "Vélo", start: `${addDays(today, -1)}T18:10`, minutes: 45, distance: 14250, kcal: 380, bpm: 131 }];
month[addDays(today, -4)].weight = 71.2;

test("moyennes : la journée en cours ne fausse pas les pas", () => {
  assert.equal(series(month, "pas", "2026-12-23", today).length, 2);
  assert.equal(average(month, "pas", today, today, today), null);
  assert.equal(Math.round(average(month, "sommeil", "2026-12-23", today, today)!), 410);
  assert.equal(Math.round(usual(month, "repos", today)! * 2) / 2, 56.5);
  assert.equal(usual({ [today]: { rest: 60 } }, "repos", today), null);
});

test("la santé en mots", () => {
  const spaces = (s: string) => s.replace(/[^\S\n]/g, " ");
  assert.equal(
    spaces(healthInBrief(month, today)),
    [
      "Cette nuit : 7 h de sommeil, de 23 h 30 à 7 h, d'habitude 6 h 50.",
      "Hier : 8 500 pas (d'habitude 8 500 pas) ; Vélo à 18 h 10, 45 min, 14,3 km, cœur à 131 en moyenne.",
      "Aujourd'hui : 1 200 pas ; cœur au repos 56 bpm (d'habitude 57 bpm).",
      "Poids : 71,2 kg (dimanche 20 décembre).",
    ].join("\n")
  );
  assert.equal(spaces(healthInALine(month, today)), "7 h de sommeil · 1 200 pas · cœur au repos 56 bpm");
  const week = spaces(tellHealth(month, addDays(today, -6), today, today, "tout"));
  assert.match(week, /^- vendredi 18 décembre \(2026-12-18\) : 7 h de sommeil, de 23 h 30 à 7 h ; 8 000 pas ; cœur au repos 56 bpm/);
  assert.match(week, /- aujourd'hui \(2026-12-24\), en cours : /);
  assert.match(week, /En moyenne par jour : sommeil 6 h 51 \(période d'avant : 6 h 49\), 8 [45]00 pas \(période d'avant : 8 500 pas\)/);
  const season = spaces(tellHealth(month, addDays(today, -39), today, today, "sommeil"));
  assert.match(season, /- semaine du lundi 21 décembre : sommeil 6 h 50/);
  assert.match(season, /Nuit la plus courte : 6 h 40/);
  assert.ok(!/pas/.test(season));
  assert.equal(tellHealth({}, today, today, today, "tout"), "");
  assert.equal(healthInBrief({}, today), "");
});

test("à l'écran, seule la dernière nuit garde ses phases", () => {
  const days = lighter({ ...sleepDays([NIGHT]), "2026-12-20": { night: { start: "2026-12-19T23:00", end: "2026-12-20T07:00", asleep: 400, awake: 10, stages: [["leger", 480]] } } });
  assert.equal(days["2026-12-20"].night!.stages.length, 0);
  assert.equal(days["2026-12-24"].night!.stages.length, 5);
});

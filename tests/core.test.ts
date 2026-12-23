import assert from "node:assert/strict";
import { test } from "node:test";
import { calculate, compile, pretty, showNumber } from "@/core/math";
import { ticks, trace, visibleRange } from "@/core/plot";
import { formulas } from "@/core/formulas";
import { completeProfile } from "@/core/profile";
import { breaths, find, fold, likeness, speakable } from "@/core/text";
import { sunTimes } from "@/core/sun";
import { addDays, addMinutes, clock, daysWords, duration, longDay, nearDay, nextTime, occurrences, parseHour, parseLocal, toDate, toLocal, weekday } from "@/core/time";
import type { AgendaEvent } from "@/core/types";

const PARIS = "Europe/Paris";
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);

test("heures locales : hiver, été, et changements d'heure", () => {
  assert.equal(toLocal(new Date("2026-12-23T22:00:00Z"), PARIS), "2026-12-23T23:00");
  assert.equal(toLocal(new Date("2026-07-14T22:30:00Z"), PARIS), "2026-07-15T00:30");
  assert.equal(toDate("2026-12-24T08:00", PARIS).toISOString(), "2026-12-24T07:00:00.000Z");
  assert.equal(toDate("2026-07-14T08:00", PARIS).toISOString(), "2026-07-14T06:00:00.000Z");
  // 2:30 on 29 March 2026 does not exist: the result must still be a sane instant that night.
  const skipped = toDate("2026-03-29T02:30", PARIS).toISOString();
  assert.equal(skipped, "2026-03-29T01:30:00.000Z");
  for (const l of ["2026-10-25T01:59", "2026-10-25T03:00", "2026-03-29T03:00", "2026-01-01T00:00"]) assert.equal(toLocal(toDate(l, PARIS), PARIS), l);
  assert.equal(toLocal(new Date("2026-12-23T22:00:00Z"), "America/Montreal"), "2026-12-23T17:00");
});

test("jours et mots", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addMinutes("2026-12-31T23:50", 20), "2027-01-01T00:10");
  assert.equal(weekday("2026-12-21"), 1);
  assert.equal(weekday("2026-12-27"), 7);
  assert.equal(longDay("2026-12-24"), "jeudi 24 décembre");
  assert.equal(longDay("2027-01-01", "2026-12-24"), "vendredi 1er janvier 2027");
  assert.equal(nearDay("2026-12-25", "2026-12-24"), "demain");
  assert.equal(clock("08:05"), "8 h 05");
  assert.equal(clock("17:00"), "17 h");
  assert.equal(duration(125), "2 h 05");
  assert.equal(daysWords([1, 2, 3, 4, 5]), "du lundi au vendredi");
  assert.equal(daysWords([1, 3]), "le lundi et mercredi");
});

test("dates écrites par un modèle", () => {
  assert.equal(parseLocal("2026-12-24T17:30"), "2026-12-24T17:30");
  assert.equal(parseLocal("2026-12-24T17:30:00+01:00"), "2026-12-24T17:30");
  assert.equal(parseLocal("2026-12-24 9h05"), "2026-12-24T09:05");
  assert.equal(parseLocal("2026-12-24", "09:00"), "2026-12-24T09:00");
  assert.equal(parseLocal("2026-02-31"), null);
  assert.equal(parseLocal("demain"), null);
  assert.equal(parseLocal("2026-12-24T27:00"), null);
  assert.equal(parseHour("7h15"), "07:15");
  assert.equal(parseHour("7 h"), "07:00");
  assert.equal(parseHour("25:00"), null);
  assert.equal(parseHour(""), null);
});

const event = (e: Partial<AgendaEvent>) => ({
  id: "a", title: "Cours", start: "2026-12-21T08:00", end: "2026-12-21T10:00", allDay: false, place: "", notes: "", repeat: "jamais" as const, except: [], ...e,
});

test("séries de l'agenda", () => {
  const weekly = occurrences([event({ repeat: "semaine", except: ["2026-12-28"] })], "2026-12-20", "2027-01-05");
  assert.deepEqual(weekly.map((o) => o.start), ["2026-12-21T08:00", "2027-01-04T08:00"]);
  assert.equal(weekly[1].end, "2027-01-04T10:00");
  assert.equal(occurrences([event({ repeat: "ouvres" })], "2026-12-21", "2026-12-27").length, 5);
  assert.equal(occurrences([event({ start: "2026-12-24T00:00", end: "2026-12-27T23:59", allDay: true })], "2026-12-26", "2026-12-30").length, 1);
  assert.equal(occurrences([event({})], "2026-12-22", "2026-12-30").length, 0);
  assert.equal(nextTime("2026-12-21T08:00", "ouvres", "2026-12-25T09:00"), "2026-12-28T08:00");
  assert.equal(nextTime("2026-12-21T08:00", "jour", "2026-12-25T07:59"), "2026-12-25T08:00");
  assert.equal(nextTime("2026-01-31T08:00", "mois", "2026-01-31T08:00"), "2026-03-31T08:00");
  assert.equal(nextTime("2026-12-21T08:00", "jamais", "2026-12-20T08:00"), null);
});

test("calculs exacts", () => {
  near(calculate("3,5*(12-4)^2"), 224);
  near(calculate("15% * 240"), 36);
  near(calculate("2+3×4"), 14);
  near(calculate("-3²"), -9);
  near(calculate("2^3^2"), 512);
  near(calculate("√2 * √2"), 2);
  near(calculate("sin(pi/6)"), 0.5);
  near(calculate("5!"), 120);
  near(calculate("12 000 / 4"), 3000);
  near(calculate("1 000 000 + 1"), 1000001);
  near(calculate("max(2; 7; 3)"), 7);
  near(calculate("|3-8|"), 5);
  near(calculate("2(3+4)"), 14);
  near(calculate("1.6e-19*2"), 3.2e-19);
  near(calculate("ln(e^2)"), 2);
  near(calculate("8/2/2"), 2);
  near(calculate("10-3-2"), 5);
  near(calculate("2^-1"), 0.5);
  for (const bad of ["", "2+", "(3", "alert(1)", "process", "3 $ 4"]) assert.throws(() => calculate(bad), Error, bad);
  assert.equal(showNumber(0.1 + 0.2), "0,3");
  assert.equal(showNumber(1 / 0), "+∞");
  assert.match(showNumber(1234567.5), /^1.234.567,5$/);
  assert.equal(showNumber(3.2e-19), "3,2 × 10^-19");
});

test("fonctions à tracer", () => {
  near(compile("f(x) = x^2 - 3x + 1")(2), -1);
  near(compile("2x² + 1")(3), 19);
  near(compile("x e^-x")(1), Math.exp(-1));
  near(compile("sin²(x) + cos²(x)")(0.7), 1);
  near(compile("exp(-t/5) sin(t)")(2), Math.exp(-0.4) * Math.sin(2));
  near(compile("u(t) = 5(1 - exp(-t/2))")(2), 5 * (1 - Math.exp(-1)));
  near(compile("1/(1+x^2)")(1), 0.5);
  near(compile("|x|")(-4), 4);
  near(compile("x sin x")(2), 2 * Math.sin(2));
  near(compile("3")(9), 3);
  assert.throws(() => compile("foo(x)"));
});

test("retrouver ce dont on parle", () => {
  const tasks = ["Rendre le DM de maths", "Appeler le dentiste", "Acheter du pain", "Réviser la chimie"];
  const id = (x: string) => x;
  assert.equal(find(tasks, "dm maths", id), tasks[0]);
  assert.equal(find(tasks, "le dentiste", id), tasks[1]);
  assert.equal(find(tasks, "pain", id), tasks[2]);
  assert.equal(find(tasks, "révisions chimie", id), tasks[3]);
  assert.equal(find(tasks, "la vaisselle", id), null);
  assert.equal(fold("Élève à l'Œuvre !"), "eleve a l oeuvre");
  assert.ok(likeness("lumière salon", "Lumière du salon") > 0.8);
});

test("du texte à la voix", () => {
  assert.equal(speakable("## Bilan\n- **Maths** : [cours](https://a.fr)\n- `x`"), "Bilan. Maths : cours x");
  const parts = breaths("Bonjour. Il est huit heures. Tu as deux cours ce matin, puis rien. La journée sera belle !");
  assert.equal(parts[0], "Bonjour.");
  assert.equal(parts.join(" "), "Bonjour. Il est huit heures. Tu as deux cours ce matin, puis rien. La journée sera belle !");
});

test("un ancien profil reçoit les nouveaux réglages", () => {
  const p = completeProfile({ name: "Ada", traits: { humour: 10 } } as never);
  assert.equal(p.traits.humour, 10);
  assert.equal(p.traits.brevity, 65);
  assert.equal(p.city.name, "Paris");
});

test("lever et coucher du soleil", () => {
  const paris = sunTimes("2026-12-23", 48.8566, 2.3522, PARIS)!;
  assert.match(paris.rise, /T08:4[0-6]$/);
  assert.match(paris.set, /T16:5[4-9]$/);
  const summer = sunTimes("2026-06-21", 48.8566, 2.3522, PARIS)!;
  assert.match(summer.rise, /T05:4[4-9]$/);
  assert.match(summer.set, /T2(1:5[5-9]|2:00)$/);
  const quebec = sunTimes("2026-12-23", 46.8139, -71.208, "America/Toronto")!;
  assert.match(quebec.rise, /^2026-12-23T07:2/);
  assert.equal(sunTimes("2026-12-23", 78.2, 15.6, "Arctic/Longyearbyen"), null);
});

test("tracé d'une fonction : cadre, coupures, graduations", () => {
  assert.deepEqual(ticks(-5, 5, 5), [-4, -2, 0, 2, 4]);
  assert.deepEqual(ticks(0, 1, 4), [0, 0.25, 0.5, 0.75, 1]);
  const inverse = (x: number) => 1 / x;
  const range = visibleRange([inverse], -5, 5);
  assert.ok(range[1] < 30 && range[0] > -30, String(range));
  assert.equal(trace(inverse, -5, 5, range).pieces.length, 2);
  const tan = (x: number) => Math.tan(x);
  assert.equal(trace(tan, -4, 4, visibleRange([tan], -4, 4)).pieces.length, 3);
  const parabola = (x: number) => x * x;
  assert.equal(trace(parabola, -5, 5, visibleRange([parabola], -5, 5)).pieces.length, 1);
  assert.equal(trace(Math.sqrt, -5, 5, visibleRange([Math.sqrt], -5, 5)).pieces.length, 1);
  const steep = (x: number) => Math.exp(x);
  assert.equal(trace(steep, -5, 5, visibleRange([steep], -5, 5)).pieces.length, 1);
  assert.deepEqual(visibleRange([() => 3], -1, 1).map(Math.round), [2, 4]);
});

test("formules : toutes les écritures deviennent des dollars, sauf dans le code", () => {
  assert.equal(formulas("Soit \\(x^2\\) et `\\(y\\)`."), "Soit $x^2$ et `\\(y\\)`.");
  assert.equal(formulas("\\[ a+b \\]"), "\n$$\na+b\n$$\n");
  assert.equal(formulas("Déjà $x$"), "Déjà $x$");
});

test("formules écrites comme à la main", () => {
  assert.equal(pretty("x^2 - 3x + 1"), "x² − 3x + 1");
  assert.equal(pretty("2*sin(pi*x) + 0.5"), "2 · sin(π · x) + 0,5");
  assert.equal(pretty("x^(-2) + sqrt(x)"), "x⁻² + √(x)");
  assert.equal(pretty("x^(2x)"), "x^(2x)");
  assert.equal(pretty("x**10"), "x¹⁰");
});

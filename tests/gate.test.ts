import assert from "node:assert/strict";
import { test } from "node:test";
import { Gate, Sentence, type Slice } from "@/core/gate";

// A voice is a number here: the judge reads it from the first sample of what it is given.
const OWNER = 7;
const OTHER = 3;
const slice = (who: number, level = 0.4): Slice => ({ pcm: new Int16Array(640).fill(who), level });
const calm = (level = 0.004): Slice => ({ pcm: new Int16Array(640).fill(1), level });

interface Scene {
  gate: Gate;
  heard: () => number[];
  refused: { slices: number; why: string }[];
  speak: (who: number, slices: number, level?: number) => Promise<void>;
  wait: (slices: number, level?: number) => Promise<void>;
  clock: { now: number; strict: boolean };
}

function scene(judge = (who: number): number | null => (who === OWNER ? 0.55 : 0.05), clock = { now: 0, strict: false }): Scene {
  const passed: Slice[] = [];
  const refused: Scene["refused"] = [];
  const gate = new Gate({
    judge: async (pcm) => {
      // The voice that is there most of the time.
      const mine = pcm.filter((x) => x === OWNER).length;
      const theirs = pcm.filter((x) => x === OTHER).length;
      return judge(mine > theirs ? OWNER : OTHER);
    },
    pass: (s) => passed.push(s),
    refused: (sentence, why) => refused.push({ slices: sentence.length, why }),
    strict: () => clock.strict,
    threshold: 0.3,
    now: () => clock.now,
  });
  const push = async (s: Slice, n: number) => {
    for (let i = 0; i < n; i++) {
      // Between two syllables, a voice almost stops: that is what tells it from a noise.
      gate.push(i % 6 === 5 && s.pcm[0] > 1 ? { ...s, level: s.level / 20 } : s);
      clock.now += 40;
      await new Promise((go) => setImmediate(go));
    }
  };
  return {
    gate,
    heard: () => passed.map((s) => s.pcm[0]).filter((x) => x > 1),
    refused,
    speak: (who, n, level) => push(slice(who, level), n),
    wait: (n, level) => push(calm(level), n),
    clock,
  };
}

test("la phrase de la personne passe entière, sans en perdre le début", async () => {
  const s = scene();
  await s.wait(20);
  await s.speak(OWNER, 14);
  assert.equal(s.heard().length, 0, "retenue tant que la voix n'est pas reconnue");
  await s.speak(OWNER, 40);
  await s.wait(40);
  assert.equal(s.heard().length, 54);
  assert.equal(s.refused.length, 0);
});

test("une autre voix ne passe pas, même longtemps", async () => {
  const s = scene();
  await s.wait(20);
  await s.speak(OTHER, 200);
  await s.wait(40);
  assert.equal(s.heard().length, 0);
  assert.deepEqual(s.refused.map((r) => r.why), ["autre"]);
  assert.ok(s.refused[0].slices >= 200, "la phrase est gardée, au cas où");
});

test("la personne reprend la parole après quelqu'un d'autre", async () => {
  const s = scene();
  await s.wait(20);
  await s.speak(OTHER, 60);
  await s.wait(20);
  await s.speak(OWNER, 50);
  await s.wait(40);
  assert.equal(s.heard().filter((x) => x === OTHER).length, 0);
  assert.equal(s.heard().length, 50);
});

test("quelqu'un parle à la suite de la personne : la porte se referme", async () => {
  const s = scene();
  await s.wait(20);
  await s.speak(OWNER, 60);
  await s.speak(OTHER, 400);
  const leaked = s.heard().filter((x) => x === OTHER).length;
  assert.ok(leaked < 200, `${leaked} tranches`);
  await s.speak(OWNER, 200);
  assert.ok(s.heard().filter((x) => x === OWNER).length > 150, "et se rouvre");
});

test("un petit mot suffit à qui vient de parler, pas à un inconnu", async () => {
  // Nobody is sure of a voice from so little.
  const vague = () => 0.1;
  const stranger = scene(vague);
  await stranger.wait(20);
  await stranger.speak(OWNER, 8);
  await stranger.wait(40);
  assert.equal(stranger.heard().length, 0);
  assert.deepEqual(stranger.refused.map((r) => r.why), ["court"]);

  let sure = 0.5;
  const known = scene(() => sure);
  await known.wait(20);
  await known.speak(OWNER, 40);
  await known.wait(40);
  sure = 0.1;
  await known.speak(OWNER, 8);
  await known.wait(40);
  assert.equal(known.heard().length, 48);
  // Much later, it is not enough any more.
  known.clock.now += 60000;
  await known.speak(OWNER, 8);
  await known.wait(40);
  assert.equal(known.heard().length, 48);
});

test("quand un accord est attendu, un petit mot ne suffit jamais", async () => {
  let sure = 0.5;
  const s = scene(() => sure);
  await s.wait(20);
  await s.speak(OWNER, 40);
  await s.wait(40);
  s.clock.strict = true;
  sure = 0.1;
  await s.speak(OWNER, 8);
  await s.wait(40);
  assert.equal(s.heard().length, 40);
  assert.equal(s.refused.at(-1)?.why, "court");
});

test("un appareil qui ne sait pas reconnaître laisse tout passer, sauf un oui", async () => {
  const s = scene(() => null);
  await s.wait(20);
  await s.speak(OTHER, 40);
  await s.wait(40);
  assert.equal(s.heard().length, 40);
  s.clock.strict = true;
  await s.speak(OTHER, 8);
  await s.wait(40);
  assert.equal(s.heard().length, 40);
});

test("une ressemblance de hasard au milieu d'une phrase ne suffit pas", async () => {
  // A stranger who sounds a little like the owner, for a moment.
  const scores = [0.1, 0.33, 0.31, 0.2];
  const s = scene(() => scores.shift() ?? 0.2);
  await s.wait(20);
  await s.speak(OTHER, 60);
  await s.wait(40);
  assert.equal(s.heard().length, 0);
  assert.deepEqual(s.refused.map((r) => r.why), ["autre"]);
});

test("une voix à peine reconnue passe entière, à la fin de sa phrase", async () => {
  const s = scene(() => 0.36);
  await s.wait(20);
  await s.speak(OWNER, 50);
  assert.equal(s.heard().length, 0, "pas encore sûr");
  await s.wait(40);
  assert.equal(s.heard().length, 50);
  assert.equal(s.refused.length, 0);
});

test("micro coupé au milieu d'un mot : la phrase est jugée tout de suite", async () => {
  const s = scene();
  await s.wait(20);
  await s.speak(OWNER, 13);
  s.gate.flush();
  await new Promise((go) => setImmediate(go));
  assert.equal(s.heard().length, 13);
});

test("un ventilateur n'est pas quelqu'un", async () => {
  const s = scene();
  await s.wait(300, 0.09);
  assert.equal(s.gate.deciding, false);
  await s.speak(OWNER, 50, 0.6);
  await s.wait(40, 0.09);
  assert.equal(s.heard().length, 50);
});

test("une phrase lue se découpe toute seule", () => {
  const all: number[] = [];
  const one = new Sentence((_, seconds) => all.push(seconds));
  const push = (s: Slice, n: number) => Array.from({ length: n }, () => one.push(s));
  push(calm(), 20);
  push(slice(OWNER), 60);
  push(calm(), 15); // a breath
  push(slice(OWNER), 40);
  assert.equal(all.length, 0);
  push(calm(), 30);
  assert.deepEqual(all, [4]);
});

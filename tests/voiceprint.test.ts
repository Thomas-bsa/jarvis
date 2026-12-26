import assert from "node:assert/strict";
import { test } from "node:test";
import { BANDS, average, likeness, pictureOf, unit } from "@/core/voiceprint";

const tone = (hz: number, seconds = 1, loud = 6000) => Int16Array.from({ length: 16000 * seconds }, (_, i) => Math.round(loud * Math.sin((2 * Math.PI * hz * i) / 16000)));

test("l'image d'un son : une colonne tous les centièmes de seconde", () => {
  const p = pictureOf(tone(440))!;
  assert.equal(p.frames, 98);
  assert.equal(p.data.length, 98 * BANDS);
  assert.ok(p.data.every(Number.isFinite));
  assert.equal(pictureOf(new Int16Array(3000)), null, "trop court");
});

test("ce qui ne change pas ne compte pas : ni le micro, ni la pièce", () => {
  const { data, frames } = pictureOf(tone(700))!;
  for (let b = 0; b < BANDS; b++) {
    let mean = 0;
    for (let f = 0; f < frames; f++) mean += data[f * BANDS + b] / frames;
    assert.ok(Math.abs(mean) < 1e-3, `bande ${b}`);
  }
  // Twice as loud, the same picture.
  const louder = pictureOf(tone(700, 1, 12000))!;
  assert.ok(louder.data.every((x, i) => Math.abs(x - data[i]) < 0.05));
});

test("chaque hauteur a sa bande", () => {
  // The second half of the sound is higher than the first: the top band moves up.
  const low = tone(300);
  const both = new Int16Array(32000);
  both.set(low);
  both.set(tone(2500), 16000);
  const { data, frames } = pictureOf(both)!;
  const top = (f: number) => {
    let best = 0;
    for (let b = 1; b < BANDS; b++) if (data[f * BANDS + b] > data[f * BANDS + best]) best = b;
    return best;
  };
  assert.ok(top(20) < 20, String(top(20)));
  assert.ok(top(frames - 20) > 40, String(top(frames - 20)));
});

test("ressemblance entre deux directions", () => {
  const a = unit([3, 4]);
  assert.deepEqual(a, [0.6, 0.8]);
  assert.ok(Math.abs(likeness(a, a) - 1) < 1e-9);
  assert.ok(Math.abs(likeness(unit([1, 0]), unit([0, 1]))) < 1e-9);
  assert.ok(Math.abs(likeness(average([unit([1, 0]), unit([0, 1])]), unit([1, 1])) - 1) < 1e-9);
});

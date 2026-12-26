// What makes a voice different from another, as numbers. First the sound becomes a picture
// (80 bands of pitch, one column every 10 ms, the way speech models are taught to see it);
// a small network then turns the picture into a direction in space. Two recordings of the
// same person point almost the same way.

const RATE = 16000;
const FRAME = 400;
const STEP = 160;
const SIZE = 512;
const HALF = SIZE / 2;
export const BANDS = 80;

const WINDOW = Float64Array.from({ length: FRAME }, (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1))) ** 0.85);

const mel = (hz: number) => 1127 * Math.log(1 + hz / 700);

/** For every band, its first bin and the weight of each bin. */
const FILTERS = (() => {
  const [low, high] = [mel(20), mel(RATE / 2)];
  const step = (high - low) / (BANDS + 1);
  return Array.from({ length: BANDS }, (_, b) => {
    const [left, middle, right] = [low + b * step, low + (b + 1) * step, low + (b + 2) * step];
    const weights: number[] = [];
    let first = -1;
    for (let k = 0; k < HALF; k++) {
      const m = mel((k * RATE) / SIZE);
      if (m <= left || m >= right) continue;
      if (first < 0) first = k;
      weights.push(m <= middle ? (m - left) / (middle - left) : (right - m) / (right - middle));
    }
    return { first: Math.max(0, first), weights: Float64Array.from(weights) };
  });
})();

const COS = Float64Array.from({ length: HALF }, (_, i) => Math.cos((2 * Math.PI * i) / SIZE));
const SIN = Float64Array.from({ length: HALF }, (_, i) => Math.sin((2 * Math.PI * i) / SIZE));
const MIRROR = Uint16Array.from({ length: SIZE }, (_, i) => {
  let r = 0;
  for (let b = 0; b < 9; b++) r |= ((i >> b) & 1) << (8 - b);
  return r;
});

/** In place, for a power of two. */
function fourier(re: Float64Array, im: Float64Array) {
  for (let i = 0; i < SIZE; i++) {
    const j = MIRROR[i];
    if (j > i) [re[i], re[j], im[i], im[j]] = [re[j], re[i], im[j], im[i]];
  }
  for (let size = 2; size <= SIZE; size *= 2) {
    const half = size / 2;
    const stride = SIZE / size;
    for (let start = 0; start < SIZE; start += size) {
      for (let k = 0; k < half; k++) {
        const [c, s] = [COS[k * stride], -SIN[k * stride]];
        const [a, b] = [start + k, start + k + half];
        const [x, y] = [re[b] * c - im[b] * s, re[b] * s + im[b] * c];
        [re[b], im[b]] = [re[a] - x, im[a] - y];
        re[a] += x;
        im[a] += y;
      }
    }
  }
}

export interface Picture {
  data: Float32Array;
  frames: number;
}

/** 16 kHz, 16 bits. Null when there is less than a quarter of a second. */
export function pictureOf(pcm: Int16Array): Picture | null {
  const frames = pcm.length < FRAME ? 0 : 1 + Math.floor((pcm.length - FRAME) / STEP);
  if (frames < 25) return null;
  const data = new Float32Array(frames * BANDS);
  const re = new Float64Array(SIZE);
  const im = new Float64Array(SIZE);
  for (let f = 0; f < frames; f++) {
    const at = f * STEP;
    let mean = 0;
    for (let i = 0; i < FRAME; i++) mean += pcm[at + i];
    mean /= FRAME;
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < FRAME; i++) {
      const x = pcm[at + i] - mean;
      const before = i ? pcm[at + i - 1] - mean : x;
      re[i] = ((x - 0.97 * before) * WINDOW[i]) / 32768;
    }
    fourier(re, im);
    for (let b = 0; b < BANDS; b++) {
      const { first, weights } = FILTERS[b];
      let sum = 0;
      for (let k = 0; k < weights.length; k++) sum += weights[k] * (re[first + k] ** 2 + im[first + k] ** 2);
      data[f * BANDS + b] = Math.log(Math.max(sum, 1.1920929e-7));
    }
  }
  // Neither the microphone nor the room must count: only what changes over time.
  for (let b = 0; b < BANDS; b++) {
    let mean = 0;
    for (let f = 0; f < frames; f++) mean += data[f * BANDS + b];
    mean /= frames;
    for (let f = 0; f < frames; f++) data[f * BANDS + b] -= mean;
  }
  return { data, frames };
}

export type Print = number[];

export function unit(v: ArrayLike<number>): Print {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1;
  return Array.from(v, (x) => x / n);
}
/** 1: the same direction; around 0: nothing in common. */
export const likeness = (a: Print, b: Print) => a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0);
export const average = (all: Print[]): Print => unit(all[0].map((_, i) => all.reduce((s, p) => s + p[i], 0)));

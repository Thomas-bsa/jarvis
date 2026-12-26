import type { Shape } from "@/core/types";

// The shapes Delta can take, as points of light: the letter Δ in space, an orb, or a face.
// All three are computed here; the face is nobody's.

/** Numbers per point: solid 3, ball 3, chance 4, facing 3, moves with the jaw, lids: drop, fade. */
export const STRIDE = 16;

type V = [number, number, number];

interface Point {
  at: V;
  /** Which way this bit of surface looks; zero for "every way". */
  facing?: V;
  jaw?: number;
  /** How far it comes down when the eyes close. */
  drop?: number;
  /** 1 when it vanishes behind closed lids. */
  fade?: number;
}

/** A fixed sequence: the same body every day. */
function dice() {
  let s = 20261223;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) | 0;
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  };
}

export function bodyOf(shape: Shape, count: number): Float32Array {
  const random = dice();
  const points = { delta: tetrahedron, orbe: orb, visage: face }[shape](count, random);
  const data = new Float32Array(count * STRIDE);
  for (let i = 0; i < count; i++) {
    const { at, facing = [0, 0, 0], jaw = 0, drop = 0, fade = 0 } = points[i];
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399963;
    // Where a point goes when Delta listens or speaks: its own side of the ball.
    const ball: V = [Math.cos(a) * r, y, Math.sin(a) * r];
    data.set([...at, ...ball, random(), random(), random(), random(), ...facing, jaw, drop, fade], i * STRIDE);
  }
  return data;
}

// ---------- Δ ----------

/** Edges first, then faces. */
function tetrahedron(count: number, random: () => number): Point[] {
  const corners = [
    [0, 1, 0],
    [0, -1 / 3, 0.9428],
    [-0.8165, -1 / 3, -0.4714],
    [0.8165, -1 / 3, -0.4714],
  ];
  const edges = [[0, 1], [0, 2], [0, 3], [1, 2], [2, 3], [3, 1]];
  const faces = [[0, 1, 2], [0, 2, 3], [0, 3, 1], [1, 2, 3]];
  return Array.from({ length: count }, (_, i) => {
    const kind = random();
    let p: number[];
    if (kind < 0.5) {
      const [a, b] = edges[i % 6];
      const k = random();
      const loose = 0.018 * (random() < 0.8 ? 0.4 : 1.6);
      p = [0, 1, 2].map((j) => corners[a][j] * (1 - k) + corners[b][j] * k + (random() - 0.5) * 2 * loose);
    } else {
      const f = faces[i % 4];
      const u = Math.sqrt(random());
      const v = random();
      const w = [1 - u, u * (1 - v), u * v];
      const inside = kind > 0.9 ? 0.25 + 0.6 * random() : 1;
      p = [0, 1, 2].map((j) => (corners[f[0]][j] * w[0] + corners[f[1]][j] * w[1] + corners[f[2]][j] * w[2]) * inside);
    }
    return { at: [p[0] * 1.16, (p[1] - 0.24) * 1.16, p[2] * 1.16] };
  });
}

// ---------- Orb ----------

/** A globe drawn by its meridians and parallels, with a heart of light. */
function orb(count: number, random: () => number): Point[] {
  const R = 0.9;
  return Array.from({ length: count }, (_, i) => {
    const kind = random();
    const spin = random() * Math.PI * 2;
    if (kind < 0.1) {
      const y = 1 - 2 * random();
      const r = Math.sqrt(1 - y * y);
      const deep = 0.3 * Math.cbrt(random());
      return { at: [Math.cos(spin) * r * deep, y * deep, Math.sin(spin) * r * deep] };
    }
    if (kind < 0.42) {
      // Nine parallels, further apart near the poles.
      const lat = ((i % 9) - 4) * 0.33;
      return { at: [Math.cos(spin) * Math.cos(lat) * R, Math.sin(lat) * R, Math.sin(spin) * Math.cos(lat) * R] };
    }
    if (kind < 0.62) {
      const lon = ((i % 6) * Math.PI) / 6;
      return { at: [Math.cos(spin) * Math.cos(lon) * R, Math.sin(spin) * R, Math.cos(spin) * Math.sin(lon) * R] };
    }
    const y = 1 - 2 * random();
    const r = Math.sqrt(1 - y * y);
    return { at: [Math.cos(spin) * r * R, y * R, Math.sin(spin) * r * R] };
  });
}

// ---------- Face ----------

// The head is a sum of simple solids melted into each other. In its own units, the chin
// is at -1 and the crown at 1; it looks towards z.

const { sqrt, abs, min, max, sin, cos, PI } = Math;

const melt = (a: number, b: number, k: number) => {
  const h = max(k - abs(a - b), 0) / k;
  return min(a, b) - h * h * k * 0.25;
};
const carve = (a: number, b: number, k: number) => -melt(-a, b, k);

function egg(x: number, y: number, z: number, rx: number, ry: number, rz: number): number {
  const [a, b, c] = [x / rx, y / ry, z / rz];
  const k0 = sqrt(a * a + b * b + c * c);
  const [d, e, f] = [a / rx, b / ry, c / rz];
  const k1 = sqrt(d * d + e * e + f * f);
  return k1 ? (k0 * (k0 - 1)) / k1 : -min(rx, ry, rz);
}
/** From a to b, `ra` thick at one end and `rb` at the other. */
function rod(x: number, y: number, z: number, a: V, b: V, ra: number, rb: number): number {
  const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [px, py, pz] = [x - a[0], y - a[1], z - a[2]];
  const h = min(1, max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  const [dx, dy, dz] = [px - bx * h, py - by * h, pz - bz * h];
  return sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h);
}

const EYE = { x: 0.235, y: 0.03, z: 0.56 };
const [BROW_IN, BROW_OUT]: V[] = [[0, 0.19, 0.645], [0.3, 0.2, 0.53]];
const [NOSE_TOP, NOSE_TIP]: V[] = [[0, 0.14, 0.67], [0, -0.21, 0.87]];
const [NECK_TOP, NECK_END]: V[] = [[0, -0.7, -0.16], [0, -1.6, -0.24]];

/** Distance to the skin, negative inside. */
function head(side: number, y: number, z: number): number {
  const x = abs(side); // both halves are the same
  let d = egg(x, y - 0.32, z + 0.1, 0.64, 0.68, 0.79);
  d = melt(d, egg(x, y + 0.28, z - 0.14, 0.49, 0.66, 0.55), 0.2);
  d = melt(d, egg(x, y + 0.87, z - 0.5, 0.16, 0.11, 0.12), 0.18);
  d = melt(d, egg(x - 0.34, y + 0.11, z - 0.46, 0.16, 0.11, 0.13), 0.16);
  d = melt(d, rod(x, y, z, BROW_IN, BROW_OUT, 0.07, 0.05), 0.09);
  d = carve(d, egg(x - EYE.x, y - EYE.y + 0.005, z - 0.77, 0.16, 0.105, 0.19), 0.09);
  d = melt(d, egg(x - EYE.x, y - EYE.y, z - EYE.z, 0.115, 0.1, 0.11), 0.02);
  d = melt(d, rod(x, y, z, NOSE_TOP, NOSE_TIP, 0.04, 0.078), 0.07);
  d = melt(d, egg(x - 0.08, y + 0.255, z - 0.77, 0.05, 0.048, 0.07), 0.04);
  d = melt(d, egg(x, y + 0.5, z - 0.625, 0.2, 0.055, 0.1), 0.05);
  d = melt(d, egg(x, y + 0.605, z - 0.615, 0.16, 0.06, 0.1), 0.05);
  d = carve(d, egg(x, y + 0.55, z - 0.75, 0.19, 0.012, 0.09), 0.03);
  d = melt(d, egg(x - 0.585 + 0.12 * (y + 0.03), y + 0.03, z + 0.03 - 0.25 * (x - 0.58), 0.045, 0.17, 0.09), 0.03);
  return melt(d, rod(x, y, z, NECK_TOP, NECK_END, 0.27, 0.31), 0.12);
}

/** Four looks around are enough to know which way the skin faces. */
function facingOf([x, y, z]: V): V {
  const e = 0.004;
  const a = head(x + e, y - e, z - e);
  const b = head(x - e, y - e, z + e);
  const c = head(x - e, y + e, z - e);
  const d = head(x + e, y + e, z + e);
  const n: V = [a - b - c + d, c - a - b + d, b - a - c + d];
  const l = sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/** Walks from outside until it meets the skin. */
function reach(from: V, way: V): V | null {
  let t = 0;
  for (let i = 0; i < 40; i++) {
    const [x, y, z] = [from[0] + way[0] * t, from[1] + way[1] * t, from[2] + way[2] * t];
    const d = head(x, y, z);
    if (d < 0.004) return [x, y, z];
    t += d;
    if (t > 3) return null;
  }
  return null;
}

const smooth = (a: number, b: number, x: number) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const LIPS = -0.55;
/** How much a bit of skin follows the jaw. */
const jawOf = ([x, y, z]: V) => smooth(LIPS + 0.015, LIPS - 0.05, y) * smooth(0.12, 0.42, z) * smooth(-1.12, -0.98, y) * smooth(0.6, 0.36, abs(x));

const skin = (p: V): Point => ({ at: p, facing: facingOf(p), jaw: jawOf(p) });

/** A line drawn on the face, seen from the front. */
function drawn(x: number, y: number): Point | null {
  const p = reach([x, y, 1.1], [0, 0, -1]);
  return p && skin([p[0], p[1], p[2] + 0.006]);
}

/** Height of the open lids above and below the middle of the eye, from its inner corner (0) to the outer one (1). */
const upperLid = (k: number) => 0.056 * sin(PI * k) ** 0.8 + 0.012 * k;
const lowerLid = (k: number) => -0.036 * sin(PI * k) + 0.012 * k;
/** Corners a little up: Delta is in a good mood. */
const smile = (u: number) => 0.022 * u * u;

function feature(random: () => number): Point | null {
  const s = random() < 0.5 ? -1 : 1;
  const k = random();
  const loose = random() - 0.5;
  const kind = random();
  const lidX = s * (EYE.x - 0.118 + 0.236 * k);
  if (kind < 0.17) {
    // Eyebrows: full near the nose, thin at the end.
    return drawn(s * (0.1 + 0.28 * k), 0.2 + 0.062 * sin(k * 2.4) - 0.026 * k + loose * 0.036 * (1 - 0.7 * k));
  }
  if (kind < 0.36) {
    const p = drawn(lidX, EYE.y + upperLid(k) + loose * 0.007);
    return p && { ...p, drop: upperLid(k) - lowerLid(k) };
  }
  // The fold above the eye.
  if (kind < 0.41) return drawn(lidX, EYE.y + upperLid(k) * 1.15 + 0.033 + loose * 0.005);
  if (kind < 0.49) return drawn(lidX, EYE.y + lowerLid(k) + loose * 0.006);
  if (kind < 0.67) {
    // Iris: a dark pupil, and light around it. The upper lid covers its top.
    const a = random() * PI * 2;
    const r = 0.021 + 0.032 * (random() < 0.45 ? 1 : random());
    const [x, y] = [cos(a) * r, sin(a) * r + 0.008];
    if (y > upperLid(0.5) - 0.006 || y < lowerLid(0.5) + 0.004) return null;
    const p = drawn(s * EYE.x + x, EYE.y + y);
    return p && { ...p, fade: 1 };
  }
  if (kind < 0.92) {
    // Lips: the upper edge with its bow, the line between them, the lower edge.
    const x = (k * 2 - 1) * 0.195;
    const u = abs(x) / 0.195;
    const part = random();
    if (part < 0.36) return drawn(x, LIPS + smile(u) + 0.072 * (1 - u ** 1.7) * (1 - 0.24 * Math.exp(-((x / 0.034) ** 2))) + loose * 0.006);
    if (part < 0.66) {
      const p = drawn(x, LIPS + smile(u) + 0.005 * cos(u * 6) + loose * 0.005);
      // Half of it goes with each lip when they part.
      return p && { ...p, jaw: random() < 0.5 ? 1 : 0 };
    }
    return drawn(x, LIPS + smile(u) - 0.09 * (1 - u ** 2.3) + loose * 0.006);
  }
  // Wings of the nose.
  const a = -0.7 + 2.5 * k;
  return drawn(s * (0.082 + 0.052 * cos(a)), -0.262 + 0.05 * sin(a));
}

function face(count: number, random: () => number): Point[] {
  const out: Point[] = [];
  const features = Math.round(count * 0.2);
  while (out.length < features) {
    const p = feature(random);
    if (p) out.push(p);
  }
  // Parallels, like the slices of a scanner: their curves give the relief.
  const SLICES = count > 4000 ? 62 : 40;
  const [LOW, HIGH] = [-1.3, 1.02];
  while (out.length < count) {
    const y = random() < 0.86 ? LOW + ((HIGH - LOW) * (Math.floor(random() * SLICES) + 0.5)) / SLICES : LOW + (HIGH - LOW) * random();
    // The bust fades out downwards.
    if (random() < smooth(-0.98, LOW, y)) continue;
    // More points in front, where the look goes.
    const a = random() < 0.84 ? (random() + random() - 1) * 1.75 : random() * PI * 2;
    const [x, z] = [sin(a), cos(a)];
    const middle = y < -0.9 ? -0.18 : 0;
    const p = reach([x * 1.05, y, middle + z * 1.05], [-x, 0, -z]);
    if (p) out.push(skin(p));
  }
  // Centred, as large as the other shapes.
  const SIZE = 1.04;
  return out.map((p) => ({ ...p, at: [p.at[0] * SIZE, (p.at[1] + 0.12) * SIZE, p.at[2] * SIZE], drop: (p.drop ?? 0) * SIZE }));
}

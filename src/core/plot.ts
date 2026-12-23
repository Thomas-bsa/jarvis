// The geometry of a curve, without any drawing.

export interface Curve {
  /** Unbroken pieces, as [x, y] pairs. */
  pieces: [number, number][][];
}

/** The part of the axis worth showing: extremes near an asymptote would crush everything else. */
export function visibleRange(functions: ((x: number) => number)[], min: number, max: number): [number, number] {
  const values: number[] = [];
  for (const f of functions) {
    for (let i = 0; i <= 400; i++) {
      const y = f(min + ((max - min) * i) / 400);
      if (Number.isFinite(y)) values.push(y);
    }
  }
  if (!values.length) return [-1, 1];
  values.sort((a, b) => a - b);
  const at = (q: number) => values[Math.round(q * (values.length - 1))];
  let [low, high] = [values[0], values[values.length - 1]];
  const [a, b] = [at(0.04), at(0.96)];
  if (high - low > 8 * (b - a || 1)) [low, high] = [a - (b - a) * 0.4, b + (b - a) * 0.4];
  // Zero is worth seeing when it is close.
  if (low > 0 && low < (high - low) * 0.4) low = 0;
  if (high < 0 && -high < (high - low) * 0.4) high = 0;
  if (high - low < 1e-9 * Math.max(1, Math.abs(high))) [low, high] = [low - 1, high + 1];
  const room = (high - low) * 0.06;
  return [low - room, high + room];
}

export function trace(f: (x: number) => number, min: number, max: number, [low, high]: [number, number], count = 600): Curve {
  const pieces: [number, number][][] = [];
  let piece: [number, number][] = [];
  const cut = () => {
    if (piece.length > 1) pieces.push(piece);
    piece = [];
  };
  const tall = high - low;
  const clamp = (y: number) => Math.min(high + tall, Math.max(low - tall, y));
  for (let i = 0; i <= count; i++) {
    const x = min + ((max - min) * i) / count;
    const y = f(x);
    if (!Number.isFinite(y)) {
      cut();
      continue;
    }
    const last = piece[piece.length - 1];
    // A jump from one edge of the picture to the other is a break, not a slope.
    if (last && Math.abs(clamp(y) - last[1]) > tall * 0.9 && Math.abs(f((x + last[0]) / 2) - (y + f(last[0])) / 2) > tall * 0.4) cut();
    piece.push([x, clamp(y)]);
  }
  cut();
  return { pieces };
}

/** Round values between two bounds. */
export function ticks(min: number, max: number, wanted: number): number[] {
  const raw = (max - min) / Math.max(1, wanted);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * power).find((s) => s >= raw * 0.999) ?? raw;
  const out: number[] = [];
  for (let i = Math.ceil(min / step - 1e-9); i * step <= max + step * 1e-9; i++) out.push(Number((i * step).toPrecision(12)));
  return out;
}

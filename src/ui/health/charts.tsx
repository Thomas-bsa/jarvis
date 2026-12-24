"use client";

import { useEffect, useRef, useState } from "react";
import { MEASURES, STAGES, STAGE_WORDS, figure, inNight, minutesIn, sayMean, type Measure, type Night, type Point, type Stage } from "@/core/health";
import { ticks } from "@/core/plot";
import { capital } from "@/core/text";
import { addDays, clock, daysBetween, duration, hourOf, longDay, weekday, weekdayName } from "@/core/time";
import type { Day } from "@/core/types";

// Measures through time. One hue for the data, everything else in grey; what a finger or
// the arrow keys point at is written out, and the page also holds a table of every number.

function useWidth() {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return [box, width] as const;
}

/** What is being pointed at, beside the finger rather than under it. */
function Tip({ x, width, children }: { x: number; width: number; children: React.ReactNode }) {
  return (
    <div className="pointer-events-none absolute top-0 z-10 rounded-lg border border-trait-fort bg-nuit-3/95 px-3 py-1.5 text-sm whitespace-nowrap" style={x > width / 2 ? { right: width - x + 10 } : { left: x + 10 }}>
      {children}
    </div>
  );
}

const BARS = new Set<Measure>(["sommeil", "pas", "distance", "etages", "actif", "kcal"]);
/** A calm heart must not look like a storm: the least a line chart shows from bottom to top. */
const LEAST: Partial<Record<Measure, number>> = { repos: 8, vfc: 16, poids: 2, spo2: 4, souffle: 3, vo2: 3 };
/** Days without a measure that a line may cross. A weight is taken now and then, a pulse every night. */
const PAUSE: Partial<Record<Measure, number>> = { poids: 60, vo2: 60 };
const MARGIN = { top: 10, right: 6, bottom: 22, left: 48 };
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

function scale(measure: Measure, values: number[]): { low: number; high: number; marks: number[]; write: (v: number) => string } {
  const [min, max] = [Math.min(...values), Math.max(...values)];
  if (measure === "sommeil") {
    const step = max > 720 ? 240 : 120;
    return { low: 0, high: max * 1.04, marks: Array.from({ length: Math.floor((max * 1.04) / step) + 1 }, (_, i) => i * step), write: (v) => (v ? `${v / 60} h` : "0") };
  }
  const write = (v: number) => figure(measure === "distance" ? v / 1000 : v);
  if (BARS.has(measure)) return { low: 0, high: max * 1.04, marks: ticks(0, max * 1.04, 4), write };
  const room = Math.max(max - min, LEAST[measure] ?? 1) * 0.62;
  const [low, high] = [(min + max) / 2 - room, (min + max) / 2 + room];
  return { low, high, marks: ticks(low, high, 3), write };
}

/** Which days get a name under the axis. */
function named(from: Day, to: Day): { day: Day; label: string }[] {
  const all = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));
  if (all.length <= 8) return all.map((day) => ({ day, label: weekdayName(day).slice(0, 3) }));
  const month = (day: Day) => MONTHS[Number(day.slice(5, 7)) - 1];
  if (all.length <= 45) return all.filter((day) => weekday(day) === 1).map((day, i) => ({ day, label: i === 0 || Number(day.slice(8)) <= 7 ? `${Number(day.slice(8))} ${month(day)}` : String(Number(day.slice(8))) }));
  return all.filter((day) => day.endsWith("-01")).map((day) => ({ day, label: month(day) }));
}

interface DayChartProps {
  measure: Measure;
  points: Point[];
  from: Day;
  to: Day;
  today: Day;
  mean: number | null;
  height?: number;
}

export function DayChart({ measure, points, from, to, today, mean, height = 172 }: DayChartProps) {
  const [box, width] = useWidth();
  const [on, setOn] = useState<Day | null>(null);
  const { label, say, grows } = MEASURES[measure];
  const bars = BARS.has(measure);
  const count = daysBetween(from, to) + 1;
  const w = Math.max(1, width - MARGIN.left - MARGIN.right);
  const h = height - MARGIN.top - MARGIN.bottom;
  const band = w / count;
  const { low, high, marks, write } = scale(measure, points.map((p) => p.value));
  const x = (day: Day) => MARGIN.left + (daysBetween(from, day) + 0.5) * band;
  const y = (v: number) => MARGIN.top + ((high - v) / (high - low)) * h;
  const shown = points.find((p) => p.day === on) ?? null;
  const last = points[points.length - 1];

  const read = (clientX: number) => {
    const at = (clientX - box.current!.getBoundingClientRect().left - MARGIN.left) / band - 0.5;
    const near = points.reduce((best, p) => (Math.abs(daysBetween(from, p.day) - at) < Math.abs(daysBetween(from, best.day) - at) ? p : best), points[0]);
    setOn(near.day);
  };
  const move = (e: React.KeyboardEvent) => {
    const i = points.findIndex((p) => p.day === on);
    if (e.key === "ArrowRight") setOn(points[Math.min(points.length - 1, i + 1)].day);
    else if (e.key === "ArrowLeft") setOn(points[i < 0 ? points.length - 1 : Math.max(0, i - 1)].day);
    else if (e.key === "Escape") setOn(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const thick = Math.max(1.5, Math.min(24, band - 2, band * 0.72));
  const bar = (p: Point) => {
    const [left, right, top, foot] = [x(p.day) - thick / 2, x(p.day) + thick / 2, y(p.value), y(0)];
    const r = Math.min(4, thick / 2, Math.max(0, foot - top));
    return `M${left} ${foot}V${top + r}Q${left} ${top} ${left + r} ${top}H${right - r}Q${right} ${top} ${right} ${top + r}V${foot}Z`;
  };
  // A line does not invent what happened while the watch was in a drawer.
  const joined = (i: number) => i > 0 && i < points.length && daysBetween(points[i - 1].day, points[i].day) <= (PAUSE[measure] ?? 4);
  const line = points.map((p, i) => `${joined(i) ? "L" : "M"}${x(p.day).toFixed(1)} ${y(p.value).toFixed(1)}`).join("");
  const dots = PAUSE[measure] ? points : points.filter((_, i) => !joined(i) && !joined(i + 1));

  return (
    <figure>
      <figcaption className="flex items-baseline justify-between gap-3">
        <span>{label}</span>
        {mean !== null && (
          <span className="text-sm text-brume">
            <svg width="18" height="2" className="mr-2 inline align-middle" aria-hidden>
              <path d="M0 1H18" stroke="currentColor" strokeWidth="1.5" strokeDasharray="5 3.5" />
            </svg>
            {sayMean(measure, mean)} en moyenne
          </span>
        )}
      </figcaption>
      <div ref={box} className="relative mt-2" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            tabIndex={0}
            aria-label={`${label}, du ${longDay(from)} au ${longDay(to)}. Dernière valeur : ${say(last.value)}, ${longDay(last.day)}.${mean === null ? "" : ` Moyenne : ${sayMean(measure, mean)}.`}`}
            className="block touch-pan-y"
            onPointerMove={(e) => read(e.clientX)}
            onPointerDown={(e) => read(e.clientX)}
            onPointerLeave={(e) => e.pointerType === "mouse" && setOn(null)}
            onKeyDown={move}
            onBlur={() => setOn(null)}
          >
            <g stroke="var(--color-encre)" shapeRendering="crispEdges">
              {marks.map((v) => (
                <path key={v} d={`M${MARGIN.left} ${Math.round(y(v)) + 0.5}H${MARGIN.left + w}`} strokeOpacity={v === 0 ? 0.32 : 0.09} />
              ))}
            </g>
            <g className="fill-brume font-mono" fontSize="10">
              {marks.map((v) => (
                <text key={v} x={MARGIN.left - 8} y={y(v)} textAnchor="end" dominantBaseline="central">
                  {write(v)}
                </text>
              ))}
              {named(from, to).map(({ day, label: name }) => (
                <text key={day} x={x(day)} y={height - 6} textAnchor={x(day) > width - 24 ? "end" : "middle"}>
                  {name}
                </text>
              ))}
            </g>
            {bars &&
              points.map((p) => (
                <path key={p.day} d={bar(p)} fill={p.day === on ? "var(--color-phase-2)" : "var(--color-courbe-1)"} fillOpacity={grows && p.day === today && p.day !== on ? 0.45 : 1} />
              ))}
            {mean !== null && <path d={`M${MARGIN.left} ${y(mean)}H${MARGIN.left + w}`} stroke="var(--color-brume)" strokeWidth="1.5" strokeDasharray="6 4" />}
            {!bars && (
              <>
                {shown && <path d={`M${x(shown.day)} ${MARGIN.top}V${MARGIN.top + h}`} stroke="var(--color-encre)" strokeOpacity=".45" />}
                <path d={line} fill="none" stroke="var(--color-courbe-1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                {[...new Set([...dots, last, ...(shown ? [shown] : [])])].map((p) => (
                  <circle key={p.day} cx={x(p.day)} cy={y(p.value)} r="4.5" fill="var(--color-courbe-1)" stroke="var(--color-nuit-2)" strokeWidth="2" />
                ))}
              </>
            )}
          </svg>
        )}
        {shown && (
          <Tip x={x(shown.day)} width={width}>
            <p className="font-medium">{say(shown.value)}</p>
            <p className="text-brume">
              {longDay(shown.day, today)}
              {grows && shown.day === today && ", en cours"}
            </p>
          </Tip>
        )}
      </div>
    </figure>
  );
}

// ---------- One night ----------

const PHASE: Record<Stage, string> = { eveil: "var(--color-phase-1)", reve: "var(--color-phase-2)", leger: "var(--color-phase-3)", profond: "var(--color-phase-4)" };
const ROW = 28;
const NAMES = 78;
const TOTALS = 62;

/** From the surface to the depths: each stage has its line, and its total at the end of it. */
export function Hypnogram({ night }: { night: Night }) {
  const [box, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const length = night.stages[night.stages.length - 1][1];
  const w = Math.max(1, width - NAMES - TOTALS);
  const height = ROW * STAGES.length + 22;
  const x = (m: number) => NAMES + (m / length) * w;
  const middle = (s: Stage) => ROW * STAGES.indexOf(s) + ROW / 2;
  const parts = night.stages.map(([stage, until], i) => ({ stage, from: i ? night.stages[i - 1][1] : 0, until }));
  const shown = at === null ? null : parts[at];

  const first = (60 - Number(night.start.slice(14))) % 60;
  const every = [1, 2, 3, 4].find((n) => ((n * 60) / length) * w >= 44) ?? 6;
  const hours = Array.from({ length: Math.floor((length - first) / 60) + 1 }, (_, i) => first + i * 60).filter((_, i) => i % every === 0);

  const read = (clientX: number) => {
    const m = ((clientX - box.current!.getBoundingClientRect().left - NAMES) / w) * length;
    const i = parts.findIndex((p) => m < p.until);
    setAt(m < 0 ? 0 : i < 0 ? parts.length - 1 : i);
  };
  const move = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") setAt((i) => Math.min(parts.length - 1, (i ?? -1) + 1));
    else if (e.key === "ArrowLeft") setAt((i) => Math.max(0, (i ?? parts.length) - 1));
    else if (e.key === "Escape") setAt(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div ref={box} className="relative" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          tabIndex={0}
          aria-label={`Phases de la nuit, de ${clock(hourOf(night.start))} à ${clock(hourOf(night.end))} : ${STAGES.map((s) => `${STAGE_WORDS[s]} ${duration(minutesIn(night, s))}`).join(", ")}.`}
          className="block touch-pan-y"
          onPointerMove={(e) => read(e.clientX)}
          onPointerDown={(e) => read(e.clientX)}
          onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}
          onKeyDown={move}
          onBlur={() => setAt(null)}
        >
          {STAGES.map((s) => (
            <g key={s}>
              <path d={`M${NAMES} ${middle(s) + 0.5}H${NAMES + w}`} stroke="var(--color-encre)" strokeOpacity=".09" shapeRendering="crispEdges" />
              <text x={0} y={middle(s)} dominantBaseline="central" fontSize="13" className="fill-brume">
                {capital(STAGE_WORDS[s])}
              </text>
              <text x={width} y={middle(s)} textAnchor="end" dominantBaseline="central" fontSize="13" className="fill-encre tabular-nums">
                {duration(minutesIn(night, s))}
              </text>
            </g>
          ))}
          {parts.slice(1).map((p, i) => (
            <path key={p.from} d={`M${x(p.from)} ${middle(parts[i].stage)}V${middle(p.stage)}`} stroke="var(--color-encre)" strokeOpacity=".28" />
          ))}
          {parts.map((p, i) => (
            <rect key={p.from} x={x(p.from)} y={middle(p.stage) - 7} width={Math.max(2, x(p.until) - x(p.from))} height={14} rx={Math.min(3, (x(p.until) - x(p.from)) / 2)} fill={PHASE[p.stage]} fillOpacity={at === null || at === i ? 1 : 0.55} />
          ))}
          <g className="fill-brume font-mono" fontSize="10">
            {hours.map((m) => (
              <text key={m} x={x(m)} y={height - 5} textAnchor="middle">
                {clock(hourOf(inNight(night, m)))}
              </text>
            ))}
          </g>
        </svg>
      )}
      {shown && (
        <Tip x={x((shown.from + shown.until) / 2)} width={width}>
          <p className="font-medium">
            {capital(STAGE_WORDS[shown.stage])}, {duration(shown.until - shown.from)}
          </p>
          <p className="text-brume">
            de {clock(hourOf(inNight(night, shown.from)))} à {clock(hourOf(inNight(night, shown.until)))}
          </p>
        </Tip>
      )}
    </div>
  );
}

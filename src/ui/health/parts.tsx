"use client";

import { MEASURES, average, saySport, sayMean, series, usual, type HealthDays, type Measure, type Night, type Sport } from "@/core/health";
import { addDays, clock, dayOf, duration, hourOf, longDay, nearDay } from "@/core/time";
import type { Day } from "@/core/types";
import { DayChart, Hypnogram } from "./charts";

// Shared by the page and by what Delta shows while it speaks.

/** Which night: the one that has just ended, or an older one. */
export const nightName = (day: Day, today: Day) => (day === today ? "Cette nuit" : day === addDays(today, -1) ? "La nuit d'avant-hier à hier" : `Nuit finie le ${longDay(day, today)}`);

/** The night in one large number, then hour by hour. */
export function NightView({ night, habit, small = false }: { night: Night; habit: number | null; small?: boolean }) {
  const h = Math.floor(night.asleep / 60);
  const unit = small ? "text-xl" : "text-2xl";
  return (
    <div>
      <p className={`${small ? "text-4xl" : "text-[3.25rem]"} leading-none font-medium`}>
        {h > 0 && (
          <>
            {h}
            <span className={`${unit} font-normal text-brume`}> h </span>
          </>
        )}
        {h > 0 ? String(night.asleep % 60).padStart(2, "0") : night.asleep}
        {h === 0 && <span className={`${unit} font-normal text-brume`}> min</span>}
      </p>
      <p className="mt-2 text-[0.9375rem] text-brume">
        De {clock(hourOf(night.start))} à {clock(hourOf(night.end))}
        {night.awake > 0 && `, dont ${duration(night.awake)} d'éveil`}.{" "}
        {habit !== null && <span className="inline-block">D&apos;habitude {duration(habit)}</span>}
      </p>
      {night.stages.length > 0 && (
        <div className={small ? "mt-4" : "mt-6"}>
          <Hypnogram night={night} />
        </div>
      )}
    </div>
  );
}

export interface Tile {
  measure: Measure;
  value: string;
  note: string;
}

/** Today's figures (or the last ones known), next to what is usual. */
export function tilesFor(days: HealthDays, measures: Measure[], day: Day, today: Day): Tile[] {
  return measures.flatMap((measure) => {
    const { of, say, grows } = MEASURES[measure];
    const known = series(days, measure, grows ? day : "0000", day);
    const last = known[known.length - 1];
    if (!last || of(days[last.day]) === undefined) return [];
    const habit = usual(days, measure, last.day);
    return [{ measure, value: say(last.value), note: [last.day !== day && nearDay(last.day, today), habit !== null && `d'habitude ${sayMean(measure, habit)}`].filter(Boolean).join(", ") }];
  });
}

/** The averages of a period. */
export const meansFor = (days: HealthDays, measures: Measure[], from: Day, to: Day, today: Day): Tile[] =>
  measures.flatMap((measure) => {
    const v = average(days, measure, from, to, today, 2);
    return v === null ? [] : [{ measure, value: sayMean(measure, v), note: "en moyenne par jour" }];
  });

export function Tiles({ list, className = "" }: { list: Tile[]; className?: string }) {
  if (!list.length) return null;
  return (
    <dl className={`grid grid-cols-2 gap-x-6 gap-y-5 ${className}`}>
      {list.map((t) => (
        <div key={t.measure} className="border-t border-trait pt-3">
          <dt className="text-sm text-brume">{MEASURES[t.measure].label}</dt>
          <dd className="mt-0.5 text-xl font-medium">{t.value}</dd>
          <dd className="text-[0.8125rem] text-brume first-letter:uppercase">{t.note}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Charts({ days, measures, from, to, today, className = "" }: { days: HealthDays; measures: Measure[]; from: Day; to: Day; today: Day; className?: string }) {
  const drawn = measures.map((measure) => ({ measure, points: series(days, measure, from, to) })).filter((c) => c.points.length > 1);
  return (
    <div className={className}>
      {drawn.map(({ measure, points }) => (
        <DayChart key={measure} measure={measure} points={points} from={from} to={to} today={today} mean={average(days, measure, from, to, today, 3)} />
      ))}
    </div>
  );
}

export function Sports({ sports, today }: { sports: Sport[]; today: Day }) {
  return (
    <ul className="divide-y divide-trait border-y border-trait">
      {[...sports].reverse().map((s) => (
        <li key={s.start} className="flex items-baseline justify-between gap-4 py-2.5">
          <span>
            {s.name}
            <span className="block text-sm text-brume first-letter:uppercase">
              {nearDay(dayOf(s.start), today)} à {clock(hourOf(s.start))}
              {s.bpm ? `, cœur à ${s.bpm} en moyenne` : ""}
            </span>
          </span>
          <span className="shrink-0 text-right tabular-nums" title={saySport(s)}>
            {duration(s.minutes)}
            {s.distance !== null && <span className="block text-sm text-brume">{MEASURES.distance.say(s.distance)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

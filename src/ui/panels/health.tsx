"use client";

import { lastWith, sportsBetween, usual, type Measure, type Topic } from "@/core/health";
import { addDays, daysBetween } from "@/core/time";
import type { Panel } from "@/core/types";
import { Charts, NightView, Sports, Tiles, meansFor, nightName, tilesFor } from "../health/parts";

const SHOWN: Record<Topic, { tiles: Measure[]; charts: Measure[] }> = {
  tout: { tiles: ["pas", "actif", "repos", "vfc"], charts: ["sommeil", "pas"] },
  sommeil: { tiles: ["spo2", "souffle"], charts: ["sommeil"] },
  activite: { tiles: ["pas", "distance", "actif", "kcal"], charts: ["pas", "actif"] },
  coeur: { tiles: ["repos", "vfc", "vo2"], charts: ["repos", "vfc"] },
  sport: { tiles: ["actif", "vo2"], charts: ["actif"] },
  poids: { tiles: ["poids"], charts: ["poids"] },
};

/** What Delta shows while it speaks of health: the day or the period, with what surrounds it. */
export default function HealthPanel({ panel }: { panel: Extract<Panel, { kind: "sante" }> }) {
  const { topic, from, to, today, days } = panel;
  const { tiles, charts } = SHOWN[topic];
  const night = topic === "tout" || topic === "sommeil" ? lastWith(Object.fromEntries(Object.entries(days).filter(([d]) => d >= from && d <= to)), "sommeil") : null;
  const sports = topic === "coeur" || topic === "poids" || topic === "sommeil" ? [] : sportsBetween(days, from, to);
  // A day or two mean little alone: the chart then shows the two weeks around them.
  const start = daysBetween(from, to) < 6 ? addDays(to, -13) : from;
  return (
    <div className="space-y-7">
      {night && (
        <div>
          <p className="mb-2 text-sm text-brume">{nightName(night.day, today)}</p>
          <NightView night={days[night.day].night!} habit={usual(days, "sommeil", night.day)} small />
        </div>
      )}
      <Tiles list={from === to ? tilesFor(days, tiles, to, today) : meansFor(days, tiles, from, to, today)} />
      <Charts days={days} measures={charts} from={start} to={to} today={today} className="space-y-6" />
      {sports.length > 0 && <Sports sports={sports.slice(-8)} today={today} />}
    </div>
  );
}

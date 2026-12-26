import { memo } from "react";
import { clock, dayOf, hourOf } from "@/core/time";
import type { Local } from "@/core/types";

// A watch with twenty-four hours: noon at the top, midnight at the bottom, the sun
// between its rising and its setting. It always shows the day to come, from now on.

export interface DialData {
  events: { title: string; start: Local; end: Local; linked: boolean }[];
  reminders: { text: string; at: Local }[];
  protocols: { name: string; at: Local }[];
  sun: { rise: Local; set: Local } | null;
}

const minutes = (l: Local) => Number(hourOf(l).slice(0, 2)) * 60 + Number(hourOf(l).slice(3, 5));
const point = (r: number, min: number) => {
  const a = ((min - 720) / 1440) * 2 * Math.PI;
  return [200 + r * Math.sin(a), 200 - r * Math.cos(a)].map((v) => v.toFixed(2)).join(" ");
};
const arc = (r: number, from: number, to: number) => {
  const span = (((to - from) % 1440) + 1440) % 1440 || 1439.9;
  return `M${point(r, from)}A${r} ${r} 0 ${span > 720 ? 1 : 0} 1 ${point(r, from + span)}`;
};

/** `hidden` is the number that the hand would cover. */
const Ticks = memo(function Ticks({ hidden }: { hidden?: number }) {
  let quarters = "";
  let hours = "";
  for (let i = 0; i < 96; i++) {
    const m = i * 15;
    if (m % 360 === 0) continue;
    if (m % 60) quarters += `M${point(197, m)}L${point(194, m)}`;
    else hours += `M${point(197, m)}L${point(190, m)}`;
  }
  return (
    <g fill="none">
      <path d={quarters} stroke="var(--color-encre)" strokeOpacity=".22" />
      <path d={hours} stroke="var(--color-encre)" strokeOpacity=".5" />
      {[0, 6, 12, 18].map((h) => (
        <g key={h}>
          <path d={`M${point(197, h * 60)}L${point(186, h * 60)}`} stroke="var(--color-encre)" strokeOpacity=".85" strokeWidth="1.4" />
          {h !== hidden && (
            <text
              x={point(162, h * 60).split(" ")[0]}
              y={point(162, h * 60).split(" ")[1]}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-brume font-mono"
              fontSize="9"
            >
              {h}
            </text>
          )}
        </g>
      ))}
    </g>
  );
});

export function Dial({ data, now, unread = false, className = "" }: { data: DialData; now: Local; unread?: boolean; className?: string }) {
  const current = minutes(now);
  const covered = [0, 6, 12, 18, 24].find((h) => Math.abs(h * 60 - current) < 25);
  const next = data.events[0];
  const say = [
    `Cadran des vingt-quatre heures à venir, il est ${clock(hourOf(now))}.`,
    data.events.length ? data.events.map((e) => `${e.title}, ${clock(hourOf(e.start))}`).join(" ; ") : unread ? "" : "Rien de prévu.",
  ].join(" ").trim();

  return (
    <svg viewBox="0 0 400 400" className={className} role="img" aria-label={say}>
      <Ticks hidden={covered === undefined ? undefined : covered % 24} />
      {data.sun && (
        <g>
          <path d={arc(176, minutes(data.sun.rise), minutes(data.sun.set))} fill="none" stroke="var(--color-encre)" strokeOpacity=".3" />
          {[data.sun.rise, data.sun.set].map((s, i) => {
            const [x, y] = point(176, minutes(s)).split(" ");
            return (
              <circle key={i} cx={x} cy={y} r="2.6" fill="var(--color-nuit)" stroke="var(--color-encre)" strokeOpacity=".6">
                <title>{`${i ? "Coucher" : "Lever"} du soleil à ${clock(hourOf(s))}`}</title>
              </circle>
            );
          })}
        </g>
      )}
      {data.events.map((e, i) => {
        const from = e.start < now ? current : minutes(e.start);
        return (
          <path
            key={i}
            d={arc(183, from, Math.max(from + 6, from + spanOf(e, now)))}
            fill="none"
            stroke="var(--color-glace)"
            strokeOpacity={e === next ? 1 : e.linked ? 0.45 : 0.6}
            strokeWidth="5"
          >
            <title>{`${e.title}, ${clock(hourOf(e.start))} à ${clock(hourOf(e.end))}`}</title>
          </path>
        );
      })}
      {data.reminders.map((r, i) => {
        const [x, y] = point(183, minutes(r.at)).split(" ");
        return (
          <circle key={i} cx={x} cy={y} r="3.6" fill="var(--color-encre)" stroke="var(--color-nuit)" strokeWidth="2">
            <title>{`Rappel à ${clock(hourOf(r.at))} : ${r.text}`}</title>
          </circle>
        );
      })}
      {data.protocols.map((p, i) => (
        <path
          key={i}
          d="M0-4.6 4.6 3.4H-4.6Z"
          transform={`translate(${point(183, minutes(p.at))}) rotate(${(minutes(p.at) / 4 + 180).toFixed(1)})`}
          fill="var(--color-ambre)"
          stroke="var(--color-nuit)"
          strokeWidth="1.6"
        >
          <title>{`Protocole ${p.name} à ${clock(hourOf(p.at))}`}</title>
        </path>
      ))}
      <g transform={`rotate(${(current / 4 + 180).toFixed(2)} 200 200)`} className="transition-transform duration-1000">
        <path d="M200 1V33" stroke="var(--color-encre)" strokeWidth="1.6" />
        <path d="M200 33 203.4 39.5H196.6Z" fill="var(--color-encre)" />
      </g>
    </svg>
  );
}

/** Minutes still to draw, never more than a full turn. */
function spanOf(e: { start: Local; end: Local }, now: Local): number {
  const from = e.start < now ? now : e.start;
  const days = (Date.parse(`${dayOf(e.end)}T00:00Z`) - Date.parse(`${dayOf(from)}T00:00Z`)) / 86400000;
  return Math.min(1439, days * 1440 + minutes(e.end) - minutes(from));
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { compile, pretty, showNumber } from "@/core/math";
import { ticks, trace, visibleRange } from "@/core/plot";

const COLOURS = ["var(--color-courbe-1)", "var(--color-courbe-2)", "var(--color-courbe-3)"];
const MARGIN = { top: 12, right: 14, bottom: 24, left: 44 };

const brief = (v: number) => (Number.isFinite(v) ? showNumber(Number(v.toPrecision(4))) : "non définie");

/** Functions on a board: slide a finger over the picture, or use the arrow keys, to read the values. */
export default function Plot({ functions, min, max }: { functions: string[]; min: number; max: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);

  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  const height = Math.round(Math.min(320, Math.max(200, width * 0.68)));
  const w = Math.max(1, width - MARGIN.left - MARGIN.right);
  const h = height - MARGIN.top - MARGIN.bottom;

  const drawn = useMemo(() => {
    const fns = functions.map((f) => compile(f));
    const range = visibleRange(fns, min, max);
    return { fns, range, curves: fns.map((f) => trace(f, min, max, range)) };
  }, [functions, min, max]);

  const names = functions.map(pretty);
  const [low, high] = drawn.range;
  const x = (v: number) => MARGIN.left + ((v - min) / (max - min)) * w;
  const y = (v: number) => MARGIN.top + ((high - v) / (high - low)) * h;
  const xs = ticks(min, max, Math.max(3, w / 48));
  const ys = ticks(low, high, Math.max(3, h / 34));
  const rows = ticks(min, max, 9);

  const read = (clientX: number) => {
    const left = box.current!.getBoundingClientRect().left + MARGIN.left;
    setAt(Math.min(max, Math.max(min, min + ((clientX - left) / w) * (max - min))));
  };
  const move = (e: React.KeyboardEvent) => {
    const step = (max - min) / 50;
    if (e.key === "ArrowRight") setAt((v) => Math.min(max, (v ?? min - step) + step));
    else if (e.key === "ArrowLeft") setAt((v) => Math.max(min, (v ?? max + step) - step));
    else if (e.key === "Escape") setAt(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div>
      {functions.length > 1 && (
        <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1">
          {functions.map((_, i) => (
            <li key={i} className="flex items-center gap-2 text-sm">
              <span className="h-0.5 w-4 rounded-full" style={{ background: COLOURS[i] }} />
              {names[i]}
            </li>
          ))}
        </ul>
      )}
      <div ref={box} className="relative" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`Courbe de ${functions.join(", ")} entre ${showNumber(min)} et ${showNumber(max)}`}
            tabIndex={0}
            className="block touch-pan-y"
            onPointerMove={(e) => read(e.clientX)}
            onPointerDown={(e) => read(e.clientX)}
            onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}
            onKeyDown={move}
            onBlur={() => setAt(null)}
          >
            {/* Grid first, data on top. */}
            <g stroke="var(--color-encre)" shapeRendering="crispEdges">
              {xs.map((v) => (
                <path key={v} d={`M${x(v)} ${MARGIN.top}V${MARGIN.top + h}`} strokeOpacity={v === 0 ? 0.42 : 0.09} />
              ))}
              {ys.map((v) => (
                <path key={v} d={`M${MARGIN.left} ${y(v)}H${MARGIN.left + w}`} strokeOpacity={v === 0 ? 0.42 : 0.09} />
              ))}
            </g>
            <g className="fill-brume font-mono" fontSize="10">
              {xs.map((v) => (
                <text key={v} x={x(v)} y={height - 7} textAnchor="middle">
                  {showNumber(v)}
                </text>
              ))}
              {ys.map((v) => (
                <text key={v} x={MARGIN.left - 7} y={y(v)} textAnchor="end" dominantBaseline="central">
                  {showNumber(v)}
                </text>
              ))}
            </g>
            <svg x={MARGIN.left} y={MARGIN.top} width={w} height={h} viewBox={`${MARGIN.left} ${MARGIN.top} ${w} ${h}`} overflow="hidden">
              {drawn.curves.map((c, i) => (
                <path
                  key={i}
                  d={c.pieces.map((p) => `M${p.map(([a, b]) => `${x(a).toFixed(1)} ${y(b).toFixed(1)}`).join("L")}`).join("")}
                  fill="none"
                  stroke={COLOURS[i]}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ))}
            </svg>
            {at !== null && (
              <g>
                <path d={`M${x(at)} ${MARGIN.top}V${MARGIN.top + h}`} stroke="var(--color-encre)" strokeOpacity=".5" />
                {drawn.fns.map((f, i) => {
                  const v = f(at);
                  return v >= low && v <= high ? (
                    <circle key={i} cx={x(at)} cy={y(v)} r="4.5" fill={COLOURS[i]} stroke="var(--color-nuit-2)" strokeWidth="2" />
                  ) : null;
                })}
              </g>
            )}
          </svg>
        )}
        {at !== null && (
          <div
            className="pointer-events-none absolute top-3 rounded-lg border border-trait-fort bg-nuit-3/95 px-3 py-2 text-sm"
            style={x(at) > width / 2 ? { right: width - x(at) + 12 } : { left: x(at) + 12 }}
          >
            <p className="releve text-brume">x = {brief(at)}</p>
            {drawn.fns.map((f, i) => (
              <p key={i} className="mt-0.5 flex items-center gap-2 font-medium whitespace-nowrap tabular-nums">
                <span className="h-0.5 w-3 rounded-full" style={{ background: COLOURS[i] }} />
                {brief(f(at))}
              </p>
            ))}
          </div>
        )}
      </div>
      <details className="mt-2 text-sm">
        <summary className="w-fit text-brume hover:text-encre">Tableau de valeurs</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="tabular-nums">
            <thead className="text-brume">
              <tr>
                <th className="py-1 pr-6 text-left font-normal">x</th>
                {functions.map((_, i) => (
                  <th key={i} className="py-1 pr-6 text-left font-normal whitespace-nowrap">
                    {names[i]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => (
                <tr key={v} className="border-t border-trait">
                  <td className="py-1 pr-6">{showNumber(v)}</td>
                  {drawn.fns.map((f, i) => (
                    <td key={i} className="py-1 pr-6">
                      {brief(f(v))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

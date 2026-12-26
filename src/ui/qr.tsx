import { encode } from "uqr";

/** A code to aim at with a phone. Always dark on light: many cameras miss the opposite. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { size, data } = encode(text, { ecc: "M", border: 2 });
  const path = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className="size-44 shrink-0 rounded-lg bg-white">
      <path d={path} fill="#05070d" />
    </svg>
  );
}

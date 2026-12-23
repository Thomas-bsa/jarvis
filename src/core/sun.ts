import { toLocal } from "./time";
import type { Day, Local } from "./types";

const rad = Math.PI / 180;

/** Sunrise and sunset, computed rather than asked for. Null where the sun does not rise or set that day. */
export function sunTimes(day: Day, lat: number, lon: number, tz: string): { rise: Local; set: Local } | null {
  const n = Date.parse(`${day}T12:00:00Z`) / 86400000 + 2440587.5 - 2451545;
  const mean = n - lon / 360;
  const m = (357.5291 + 0.98560028 * mean) * rad;
  const centre = 1.9148 * Math.sin(m) + 0.02 * Math.sin(2 * m) + 0.0003 * Math.sin(3 * m);
  const long = (m / rad + centre + 180 + 102.9372) * rad;
  const transit = mean + 0.0053 * Math.sin(m) - 0.0069 * Math.sin(2 * long);
  const tilt = Math.asin(Math.sin(long) * Math.sin(23.4397 * rad));
  const cos = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(tilt)) / (Math.cos(lat * rad) * Math.cos(tilt));
  if (Math.abs(cos) > 1) return null;
  const half = Math.acos(cos) / rad / 360;
  const at = (t: number) => toLocal(new Date((t + 2451545 - 2440587.5) * 86400000), tz);
  return { rise: at(transit - half), set: at(transit + half) };
}

import "server-only";
import type { City, Sky, Weather } from "@/core/types";
import { cached } from "../db";
import { readJson } from "./web";

// Open-Meteo: free, no key, no account.

interface Place {
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
  admin1?: string;
  country?: string;
}

export interface FoundCity extends City {
  detail: string;
}

export async function searchCity(name: string, count = 5): Promise<FoundCity[]> {
  const r = await readJson<{ results?: Place[] }>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=${count}&language=fr&format=json`
  );
  return (r.results ?? []).map((p) => ({
    name: p.name,
    lat: p.latitude,
    lon: p.longitude,
    tz: p.timezone,
    detail: [p.admin1, p.country].filter(Boolean).join(", "),
  }));
}

interface Forecast {
  current: { time: string; temperature_2m: number; apparent_temperature: number; weather_code: number; wind_speed_10m: number; is_day: number };
  hourly: { time: string[]; temperature_2m: number[]; precipitation_probability: number[]; weather_code: number[]; is_day: number[] };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    sunrise: string[];
    sunset: string[];
  };
}

/** World Meteorological Organization codes. */
function sky(code: number, day = 1): Sky {
  if (code <= 1) return day ? "soleil" : "nuit";
  if (code === 2) return day ? "eclaircies" : "nuages";
  if (code === 3) return "nuages";
  if (code <= 48) return "brume";
  if (code <= 67) return "pluie";
  if (code <= 77 || code === 85 || code === 86) return "neige";
  if (code <= 82) return "averses";
  return "orage";
}

export const SKY_WORDS: Record<Sky, string> = {
  soleil: "ciel dégagé",
  nuit: "ciel dégagé",
  eclaircies: "belles éclaircies",
  nuages: "ciel couvert",
  brume: "brouillard",
  pluie: "pluie",
  averses: "averses",
  neige: "neige",
  orage: "orages",
};

export async function weatherIn(city: City): Promise<Weather> {
  const at = `${city.lat.toFixed(2)},${city.lon.toFixed(2)}`;
  return cached(`meteo:${at}`, 20 * 60, async () => {
    const f = await readJson<Forecast>(
      `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}` +
        "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day" +
        "&hourly=temperature_2m,precipitation_probability,weather_code,is_day" +
        "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset" +
        "&timezone=auto&forecast_days=7"
    );
    const from = Math.max(0, f.hourly.time.findIndex((t) => t > f.current.time.slice(0, 13)));
    const now = sky(f.current.weather_code, f.current.is_day);
    return {
      place: city.name,
      now: {
        temp: Math.round(f.current.temperature_2m),
        feels: Math.round(f.current.apparent_temperature),
        wind: Math.round(f.current.wind_speed_10m),
        sky: now,
        words: SKY_WORDS[now],
      },
      hours: f.hourly.time.slice(from, from + 12).map((time, i) => ({
        time: time.slice(11, 16),
        temp: Math.round(f.hourly.temperature_2m[from + i]),
        rain: f.hourly.precipitation_probability[from + i] ?? 0,
        sky: sky(f.hourly.weather_code[from + i], f.hourly.is_day[from + i]),
      })),
      days: f.daily.time.map((day, i) => ({
        day,
        min: Math.round(f.daily.temperature_2m_min[i]),
        max: Math.round(f.daily.temperature_2m_max[i]),
        rain: f.daily.precipitation_probability_max[i] ?? 0,
        sky: sky(f.daily.weather_code[i]),
      })),
      sunrise: f.daily.sunrise[0].slice(11, 16),
      sunset: f.daily.sunset[0].slice(11, 16),
    };
  });
}

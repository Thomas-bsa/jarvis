"use client";

import { useEffect, useId, useState } from "react";
import type { City } from "@/core/types";

type Found = City & { detail: string };

/** The city gives Delta the time, the sun and the weather. */
export function CityField({ value, onChange }: { value: City; onChange: (c: City) => void }) {
  const id = useId();
  const [text, setText] = useState(value.name);
  const [found, setFound] = useState<Found[]>([]);
  const [trouble, setTrouble] = useState<string | null>(null);
  const searching = text.trim().length >= 2 && text.trim() !== value.name;

  useEffect(() => {
    if (!searching) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/villes?nom=${encodeURIComponent(text.trim())}`, { signal: stop.signal });
        const data = (await res.json()) as { villes?: Found[]; error?: string };
        if (!res.ok) throw new Error(data.error);
        setFound(data.villes ?? []);
        setTrouble(data.villes?.length ? null : "Aucune ville de ce nom.");
      } catch {
        if (!stop.signal.aborted) setTrouble("La recherche de villes ne répond pas. Tu pourras choisir plus tard, dans les réglages.");
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [text, searching]);

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm text-brume">
        Ta ville
      </label>
      <input id={id} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" spellCheck={false} className="champ" />
      {searching ? (
        found.length ? (
          <ul className="mt-2 divide-y divide-trait overflow-hidden rounded-xl border border-trait">
            {found.map((c) => (
              <li key={`${c.lat},${c.lon}`}>
                <button
                  type="button"
                  className="block min-h-11 w-full px-4 py-2 text-left hover:bg-white/5"
                  onClick={() => {
                    onChange({ name: c.name, lat: c.lat, lon: c.lon, tz: c.tz });
                    setText(c.name);
                    setFound([]);
                  }}
                >
                  {c.name} <span className="text-sm text-brume">{c.detail}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          trouble && <p className="mt-2 text-sm text-brume">{trouble}</p>
        )
      ) : (
        <p className="mt-1.5 text-[0.8125rem] text-brume">Heure de {value.tz.split("/").pop()?.replaceAll("_", " ")}. Sert à l&apos;heure, au soleil et à la météo.</p>
      )}
    </div>
  );
}

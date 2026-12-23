"use client";

import { useState } from "react";
import type { Voice } from "@/core/types";
import { engine } from "./engine";
import { Icon } from "./icons";

/** Each voice introduces itself; the one that is chosen stays lit. */
export function Voices({ voices, value, name, tone, onChange, disabled }: {
  voices: Voice[];
  value: string;
  /** How the voice addresses its owner while introducing itself. */
  name: string;
  tone: "tu" | "vous";
  onChange: (v: Voice) => void;
  disabled?: boolean;
}) {
  const [playing, setPlaying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const listen = async (v: Voice) => {
    setPlaying(v.id);
    setError(null);
    try {
      const hello = name ? `Bonsoir, ${name}. ` : "Bonsoir. ";
      await engine.read(`${hello}Je suis Delta. ${tone === "vous" ? "Vous m'entendez, et je vous écoute" : "Tu m'entends, et je t'écoute"} : par quoi commence-t-on ?`, v.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPlaying((p) => (p === v.id ? null : p));
    }
  };

  return (
    <div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {voices.map((v) => {
          const chosen = v.id === value;
          return (
            <li key={v.id} className={`flex items-center rounded-xl border transition-colors ${chosen ? "border-ambre bg-ambre/8" : "border-trait hover:border-trait-fort"}`}>
              <button type="button" aria-pressed={chosen} onClick={() => onChange(v)} className="min-h-14 min-w-0 flex-1 rounded-xl py-2 pl-4 text-left">
                <span className={`block leading-tight ${chosen ? "text-ambre" : ""}`}>{v.label}</span>
                <span className="block truncate text-[0.8125rem] text-brume">
                  {v.gender === "f" ? "Femme" : "Homme"}
                  {v.style && `, ${v.style}`}
                </span>
              </button>
              <button
                type="button"
                disabled={disabled || playing === v.id}
                onClick={() => void listen(v)}
                aria-label={`Écouter la voix ${v.label}`}
                title="Écouter"
                className="grid size-12 shrink-0 place-items-center rounded-xl text-brume hover:text-encre disabled:opacity-40"
              >
                <Icon name="lecture" className={`size-5 ${playing === v.id ? "animate-pouls text-ambre" : ""}`} />
              </button>
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-3 text-sm text-braise">
          {error}
        </p>
      )}
    </div>
  );
}

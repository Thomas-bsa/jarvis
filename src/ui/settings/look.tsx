"use client";

import { LIGHTS, SHAPE_NAMES, voiceOf } from "@/core/look";
import { COLOURS, SHAPES, type Look } from "@/core/types";
import { Hologram } from "../hologram";
import { Choice } from "../kit";
import { Tint } from "../tint";

/** What Delta looks like. It changes under your eyes. */
export function LookChoice({ value, onChange }: { value: Look; onChange: (look: Look) => void }) {
  return (
    <div className="grid items-center gap-6 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-8">
      <Tint colour={value.colour} />
      <Hologram look={value} points={3200} className="relative mx-auto aspect-square w-56 sm:w-full" />
      <div className="space-y-6">
        <Choice label="Forme" value={value.shape} options={SHAPES.map((s) => ({ value: s, label: SHAPE_NAMES[s] }))} onChange={(shape) => onChange({ ...value, shape })} />
        <fieldset>
          <legend className="mb-2 text-sm text-brume">Ta couleur</legend>
          <div className="grid max-w-md grid-cols-4 gap-y-3 sm:grid-cols-7">
            {COLOURS.map((c) => (
              <label key={c} className="flex flex-col items-center gap-1.5 text-[0.75rem] text-brume has-checked:text-encre has-focus-visible:outline-2">
                <input type="radio" name="couleur" value={c} checked={value.colour === c} onChange={() => onChange({ ...value, colour: c })} className="peer sr-only" />
                <span
                  aria-hidden
                  style={{ background: LIGHTS[c].ink }}
                  className="size-8 rounded-full ring-offset-3 ring-offset-nuit transition-shadow peer-checked:ring-2 peer-checked:ring-encre hover:ring-2 hover:ring-trait-fort"
                />
                {LIGHTS[c].name}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="text-sm text-brume">
          Tes mots, tes boutons et l&apos;hologramme la prennent. La voix de Delta reste {voiceOf(value.colour) === "ambre" ? "ambrée" : "bleue"}, pour savoir d&apos;un coup d&apos;œil qui parle. Demande-le aussi de vive voix : « Mets-toi en rouge », « Prends un visage ».
        </p>
      </div>
    </div>
  );
}

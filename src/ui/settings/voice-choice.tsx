"use client";

import { useState } from "react";
import { fold } from "@/core/text";
import type { Gender, Voice } from "@/core/types";
import { FIRST_CHOICES } from "@/core/voices";
import { Button, Choice, Problem } from "../kit";
import { Voices } from "../voices";

interface Catalogue {
  studio: Voice[];
  francaises: Voice[];
}
const PAGE = 24;

/** A few voices to begin with, then the whole catalogue on request. */
export function VoiceChoice({ value, name, tone, onChange }: { value: Voice; name: string; tone: "tu" | "vous"; onChange: (v: Voice) => void }) {
  const [all, setAll] = useState<Catalogue | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gender, setGender] = useState<Gender | "tous">("tous");
  const [text, setText] = useState("");
  const [shown, setShown] = useState(PAGE);
  const props = { value: value.id, name, tone, onChange };

  if (!all) {
    const some = FIRST_CHOICES.some((v) => v.id === value.id) ? FIRST_CHOICES : [value, ...FIRST_CHOICES];
    return (
      <>
        <Voices voices={some} {...props} />
        <Button
          className="mt-3"
          busy={loading}
          onClick={async () => {
            setLoading(true);
            setError(null);
            try {
              const res = await fetch("/api/voix/catalogue");
              if (!res.ok) throw new Error();
              setAll((await res.json()) as Catalogue);
            } catch {
              setError("Le catalogue ne répond pas. Réessaie dans un instant.");
            } finally {
              setLoading(false);
            }
          }}
        >
          {loading ? "Chargement" : "Voir toutes les voix"}
        </Button>
        <Problem>{error}</Problem>
      </>
    );
  }

  const wanted = fold(text);
  const list = [...all.studio, ...all.francaises].filter((v) => (gender === "tous" || v.gender === gender) && (!wanted || fold(`${v.label} ${v.style}`).includes(wanted)));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <Choice
          label="Voix"
          value={gender}
          options={[
            { value: "tous", label: "Toutes" },
            { value: "f", label: "Femmes" },
            { value: "m", label: "Hommes" },
          ]}
          onChange={(g) => {
            setGender(g);
            setShown(PAGE);
          }}
        />
        <input type="search" value={text} onChange={(e) => setText(e.target.value)} aria-label="Chercher une voix" placeholder="Nom ou qualité : grave, douce…" className="champ sm:!w-64" />
      </div>
      <Voices voices={list.slice(0, shown)} {...props} />
      {!list.length && <p className="py-2 text-brume">Aucune voix ne correspond.</p>}
      <div className="mt-3 flex items-center gap-4">
        {list.length > shown && <Button onClick={() => setShown(shown + PAGE)}>En voir plus</Button>}
        <span className="text-sm text-brume">
          {list.length} voix{!all.francaises.length && ". Le catalogue français étendu n'est pas ouvert à ta clé."}
        </span>
      </div>
    </>
  );
}

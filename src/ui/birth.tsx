"use client";

import { useState } from "react";
import type { Profile } from "@/core/types";
import { FIRST_CHOICES } from "@/core/voices";
import { giveBirth } from "@/server/actions/access";
import { CityField } from "./cities";
import { Button, Choice, Field, Problem, useAct } from "./kit";
import { Threshold } from "./threshold";
import { Voices } from "./voices";

const STEPS = 3;

/** Three questions, and Delta knows who it belongs to. */
export function Birth({ profile, canSpeak }: { profile: Profile; canSpeak: boolean }) {
  const [step, setStep] = useState(0);
  const [p, setP] = useState(profile);
  const [morning, setMorning] = useState("07:15");
  const [brief, setBrief] = useState(true);
  const { run, busy, error } = useAct();
  const change = (c: Partial<Profile>) => setP((x) => ({ ...x, ...c }));
  const ready = p.name.trim().length > 0;

  return (
    <Threshold>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          if (step < STEPS - 1) setStep(step + 1);
          else run(() => giveBirth(p, brief ? morning : null));
        }}
      >
        <p className="flex gap-1.5" role="img" aria-label={`Étape ${step + 1} sur ${STEPS}`}>
          {Array.from({ length: STEPS }, (_, i) => (
            <span key={i} className={`h-0.5 w-8 rounded-full transition-colors ${i <= step ? "bg-glace" : "bg-white/15"}`} />
          ))}
        </p>

        <div key={step} className="animate-monter">
          {step === 0 && (
            <>
              <h1 className="mt-5 font-serif text-[2rem] leading-tight">À qui vais-je parler ?</h1>
              <div className="mt-6 space-y-5">
                <Field label="Ton prénom">
                  <input value={p.name} onChange={(e) => change({ name: e.target.value })} required maxLength={60} autoFocus autoComplete="given-name" className="champ" />
                </Field>
                <Field label="Comment Delta doit t'appeler" hint="Ton prénom, un surnom, « Patron », « Capitaine »… Vide : ton prénom.">
                  <input value={p.callMe} onChange={(e) => change({ callMe: e.target.value })} maxLength={40} placeholder={p.name.trim() || "Ton prénom"} autoComplete="off" className="champ" />
                </Field>
                <Choice
                  label="Delta te dit"
                  value={p.tone}
                  options={[
                    { value: "tu", label: "tu" },
                    { value: "vous", label: "vous" },
                  ]}
                  onChange={(tone) => change({ tone })}
                />
                <Choice
                  label="Pour parler de toi, Delta accorde"
                  value={p.grammar}
                  options={[
                    { value: "m", label: "au masculin" },
                    { value: "f", label: "au féminin" },
                    { value: "n", label: "sans genre" },
                  ]}
                  onChange={(grammar) => change({ grammar })}
                />
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <h1 className="mt-5 font-serif text-[2rem] leading-tight">Quelle voix pour Delta ?</h1>
              <p className="mt-2 text-brume">
                {canSpeak ? "Écoute, puis choisis. Il y en a des centaines d'autres dans les réglages." : "L'écoute sera possible quand la clé Gemini sera ajoutée. Choisis au portrait, tu changeras quand tu veux."}
              </p>
              <div className="mt-5">
                <Voices voices={FIRST_CHOICES} value={p.voice.id} name={p.callMe || p.name} tone={p.tone} onChange={(voice) => change({ voice })} disabled={!canSpeak} />
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h1 className="mt-5 font-serif text-[2rem] leading-tight">Où commence ta journée ?</h1>
              <div className="mt-6 space-y-6">
                <CityField value={p.city} onChange={(city) => change({ city })} />
                <fieldset className="rounded-xl border border-trait p-4">
                  <label className="flex items-start gap-3">
                    <input type="checkbox" checked={brief} onChange={(e) => setBrief(e.target.checked)} className="mt-1 size-4" />
                    <span>
                      Un point chaque matin de semaine
                      <span className="mt-0.5 block text-[0.8125rem] leading-snug text-brume">Météo, agenda, choses à faire et nouvelles, préparés par Delta avant ton réveil.</span>
                    </span>
                  </label>
                  {brief && (
                    <label className="mt-3 ml-7 flex items-center gap-3 text-sm text-brume">
                      à
                      <input type="time" value={morning} onChange={(e) => setMorning(e.target.value)} required className="champ !w-32" />
                    </label>
                  )}
                </fieldset>
              </div>
            </>
          )}
        </div>

        <div className="mt-7 flex items-center gap-3">
          <Button type="submit" tone="plein" busy={busy} disabled={!ready} className="min-h-12 px-6">
            {step < STEPS - 1 ? "Continuer" : busy ? "Delta s'éveille" : "Donner vie à Delta"}
          </Button>
          {step > 0 && (
            <Button tone="nu" onClick={() => setStep(step - 1)}>
              Retour
            </Button>
          )}
        </div>
        <div className="mt-3">
          <Problem>{error}</Problem>
        </div>
      </form>
    </Threshold>
  );
}

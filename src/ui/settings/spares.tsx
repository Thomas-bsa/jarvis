"use client";

import { useState } from "react";
import { plugSpare, preferSpare, setSpareModel, spareModels, unplugSpare } from "@/server/actions/spares";
import type { SpareState } from "@/server/spares";
import { Icon } from "../icons";
import { Button, Choice, Field, Problem, Remove, Switch, useAct } from "../kit";
import { Section } from "../page";

const SERVICES = [
  {
    id: "groq",
    name: "Groq",
    starts: /^gsk_/,
    page: "https://console.groq.com/keys",
    about: "Gratuit et très rapide, avec un nombre limité de demandes par jour. Comprend aussi ta voix. D'après sa documentation, il ne garde pas tes textes, sauf réglage contraire.",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    starts: /^sk-or-/,
    page: "https://openrouter.ai/settings/keys",
    about: "Gratuit, une cinquantaine de demandes par jour : il choisit un modèle gratuit disponible. Avec du crédit, il en ouvre des centaines d'autres. Certains modèles gratuits peuvent apprendre de ce que tu écris : cela se refuse sur son site, dans Settings puis Privacy.",
  },
  {
    id: "mistral",
    name: "Mistral",
    starts: /^[A-Za-z0-9]{32}$/,
    page: "https://console.mistral.ai/api-keys",
    about: "Une entreprise française. Payant, ou gratuit selon l'offre du moment. Comprend aussi ta voix.",
  },
  {
    id: "openai",
    name: "OpenAI",
    starts: /^sk-(?!or-)/,
    page: "https://platform.openai.com/api-keys",
    about: "Payant, à l'usage. Comprend aussi ta voix.",
  },
];

/** Who answers when Gemini has nothing left to give. */
export function Spares({ spares }: { spares: SpareState[] }) {
  return (
    <Section
      id="secours"
      title="IA de secours"
      note="Quand Gemini n'a plus de demandes gratuites, Delta continue d'elle-même avec Gemma, les modèles ouverts de Google : il n'y a rien à faire. Tu peux ajouter une autre IA, pour les jours où Google ne répond plus du tout."
    >
      {spares.length > 0 && (
        <ul className="mb-8 divide-y divide-trait border-y border-trait">
          {spares.map((s) => (
            <Kept key={s.id} spare={s} />
          ))}
        </ul>
      )}
      <Add />
      <p className="mt-5 max-w-prose text-[0.9375rem] text-brume">
        Ce que tu dis à Delta part alors chez ce service, avec ce qu&apos;il lui faut pour répondre : ton agenda, ta mémoire. La conversation en direct, elle, a toujours besoin de Gemini : sans lui, Delta répond phrase après phrase.
      </p>
    </Section>
  );
}

function Kept({ spare }: { spare: SpareState }) {
  const { run, busy, error, said } = useAct();
  const [models, setModels] = useState<string[] | null>(null);
  const look = () =>
    run(async () => {
      const { models: found, ...o } = await spareModels(spare.id);
      if (o.ok) setModels(found ?? []);
      return o;
    });
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="min-w-0">
          {spare.name}
          <span className="block truncate text-[0.8125rem] text-brume">
            {spare.model}
            {spare.sees && ", regarde les images"}
            {spare.hears && ", comprend ta voix"}
          </span>
        </span>
        <span className="flex items-center gap-1">
          {!models && (
            <Button tone="nu" busy={busy} onClick={look}>
              {busy ? "Un instant" : "Changer de modèle"}
            </Button>
          )}
          <Remove small label={`Retirer ${spare.name}`} busy={busy} onConfirm={() => run(() => unplugSpare(spare.id))} />
        </span>
      </div>
      {models && (
        <Field label="Son modèle" hint="Delta l'essaie avant de le garder." className="mt-2 max-w-md">
          <select value={spare.model} disabled={busy} onChange={(e) => run(() => setSpareModel(spare.id, e.target.value))} className="champ">
            {!models.includes(spare.model) && <option value={spare.model}>{spare.model}</option>}
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Switch
        label="Lui confier les réflexions difficiles"
        hint="Exercices, code, textes à rédiger, rapports de recherche : cette IA passe alors avant Gemini."
        checked={spare.deep}
        disabled={busy}
        onChange={(on) => run(() => preferSpare(on ? spare.id : null))}
      />
      <Problem>{error}</Problem>
      {said && <p className="text-sm text-sauge">{said}</p>}
    </li>
  );
}

function Add() {
  const { run, busy, error, said } = useAct();
  const [id, setId] = useState(SERVICES[0].id);
  const [key, setKey] = useState("");
  const service = SERVICES.find((s) => s.id === id)!;
  const type = (text: string) => {
    setKey(text);
    // The beginning of a key says where it comes from.
    const from = SERVICES.find((s) => s.starts.test(text.trim()));
    if (from) setId(from.id);
  };
  return (
    <form
      className="max-w-lg space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => plugSpare(id, key),
          () => setKey("")
        );
      }}
    >
      <Choice label="Ajouter une IA" value={id} options={SERVICES.map((s) => ({ value: s.id, label: s.name }))} onChange={setId} />
      <p className="text-[0.9375rem] text-brume">
        {service.about}{" "}
        <a href={service.page} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-glace hover:underline">
          Obtenir une clé <Icon name="dehors" className="size-4" />
        </a>
      </p>
      <Field label="Sa clé">
        <input value={key} onChange={(e) => type(e.target.value)} required type="password" autoComplete="off" spellCheck={false} maxLength={300} className="champ" />
      </Field>
      <Problem>{error}</Problem>
      {said && <p className="text-sm text-sauge">{said}</p>}
      <Button type="submit" busy={busy} disabled={!key.trim()}>
        {busy ? "Delta l'essaie" : "Essayer et garder"}
      </Button>
    </form>
  );
}

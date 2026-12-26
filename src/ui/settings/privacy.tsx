"use client";

import Link from "next/link";
import { useState } from "react";
import type { Profile } from "@/core/types";
import { eraseEverything } from "@/server/actions/settings";
import { Icon } from "../icons";
import { Button, Field, Problem, Remove, Switch, useAct } from "../kit";
import { Section } from "../page";

export function Privacy({ profile, onChange }: { profile: Profile; onChange: (c: Partial<Profile>) => void }) {
  return (
    <Section id="donnees" title="Données" note="Tout ce que Delta sait est dans ta base. L'empreinte de ta voix et la clé du compagnon ne quittent pas cet appareil.">
      <div className="divide-y divide-trait border-y border-trait">
        <Switch label="Garder mes conversations" hint="Leur texte et un résumé, pour que Delta s'en souvienne. Le son n'est jamais enregistré." checked={profile.keepTalks} onChange={(keepTalks) => onChange({ keepTalks })} />
        <Switch label="Apprendre à me connaître" hint="Après une conversation, Delta retient les faits durables que tu as dits. Tu peux tout relire et corriger dans Mémoire." checked={profile.learn} onChange={(learn) => onChange({ learn })} />
      </div>
      <p className="mt-4 max-w-prose text-[0.9375rem] text-brume">
        Pour comprendre et parler, Delta envoie ta voix, tes textes et ce que tu montres à Gemini, de Google. Avec une clé gratuite, Google peut les relire et s&apos;en servir pour améliorer ses produits : évite d&apos;y confier des
        secrets. Avec une clé payante, non. Cela vaut aussi pour ton agenda et ta santé quand Delta t&apos;en parle ; pour la santé, un réglage de la partie Google l&apos;empêche. Si tu as ajouté une IA de secours, ces textes partent chez elle quand elle répond. Si tu as lancé le compagnon de ton ordinateur, ce qu&apos;il répond (l&apos;état de la machine, les noms des fichiers que tu cherches) va aussi à Gemini, pour que Delta te le dise.
      </p>
      <div className="mt-5 flex flex-wrap items-start gap-3">
        <a href="/api/export" download className="inline-flex min-h-10 items-center gap-2 rounded-[10px] border border-trait-fort px-4 text-[0.9375rem] hover:border-glace hover:text-glace">
          <Icon name="telecharger" className="-ml-0.5 size-[1.125rem]" />
          Tout télécharger
        </a>
        <Link href="/journal" className="inline-flex min-h-10 items-center gap-2 rounded-[10px] border border-trait-fort px-4 text-[0.9375rem] hover:border-glace hover:text-glace">
          <Icon name="journal" className="-ml-0.5 size-[1.125rem]" />
          Journal des actions
        </Link>
        <Erase />
      </div>
    </Section>
  );
}

function Erase() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const { run, busy, error } = useAct();
  if (!open) {
    return (
      <Button tone="danger" onClick={() => setOpen(true)}>
        Tout effacer
      </Button>
    );
  }
  return (
    <div className="w-full space-y-3 rounded-xl border border-braise/40 p-4">
      <p>Mémoire, agenda, listes, notes, santé, protocoles et code d&apos;accès : tout disparaît, sans retour possible. Delta renaîtra de zéro.</p>
      <Field label="Ton code, pour confirmer" className="max-w-xs">
        <input type="password" value={code} onChange={(e) => setCode(e.target.value)} autoFocus autoComplete="current-password" className="champ" />
      </Field>
      <Problem>{error}</Problem>
      <div className="flex gap-2">
        {code && <Remove label="Effacer pour toujours" busy={busy} onConfirm={() => run(() => eraseEverything(code))} />}
        <Button tone="nu" onClick={() => setOpen(false)}>
          Annuler
        </Button>
      </div>
    </div>
  );
}

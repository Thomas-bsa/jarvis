"use client";

import { useState } from "react";
import { addCalendar, deleteCalendar } from "@/server/actions/automation";
import { Button, Field, Problem, Remove, useAct } from "../kit";
import { Section } from "../page";

export interface LinkedCalendar {
  id: string;
  name: string;
  host: string;
  /** Google already gives this calendar: its copy is left aside. */
  twin: boolean;
}

export function Calendars({ calendars }: { calendars: LinkedCalendar[] }) {
  const { run, busy, error, said } = useAct();
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  return (
    <Section id="agendas" title="Autres agendas" note="Delta lit aussi tes agendas Apple, Outlook, ou tout autre au format iCal, sans jamais les modifier. Pour Google Agenda, préfère la liaison ci-dessus : elle va dans les deux sens.">
      {calendars.length > 0 && (
        <ul className="mb-5 divide-y divide-trait border-y border-trait">
          {calendars.map((c) => (
            <Linked key={c.id} c={c} />
          ))}
        </ul>
      )}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () => addCalendar(url, name),
            () => {
              setUrl("");
              setName("");
            }
          );
        }}
      >
        <Field label="Adresse iCal de l'agenda">
          <input value={url} onChange={(e) => setUrl(e.target.value)} required inputMode="url" autoComplete="off" spellCheck={false} maxLength={2000} placeholder="https://…/basic.ics" className="champ" />
        </Field>
        <Field label="Son nom" className="max-w-xs">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Cours, Travail, Famille…" className="champ" />
        </Field>
        <Problem>{error}</Problem>
        {said && <p className="text-sm text-sauge">{said}</p>}
        <Button type="submit" busy={busy} disabled={!url.trim()}>
          {busy ? "Lecture de l'agenda" : "Relier"}
        </Button>
      </form>
      <details className="mt-4 text-[0.9375rem]">
        <summary className="w-fit text-brume hover:text-encre">Où trouver cette adresse</summary>
        <ul className="mt-2 max-w-prose space-y-2 text-brume">
          <li>Google Agenda, sur ordinateur : Paramètres, clique sur ton agenda, puis « Adresse secrète au format iCal ».</li>
          <li>Apple : dans Calendrier, le bouton à côté de l&apos;agenda, puis « Calendrier public », et copie le lien.</li>
          <li>Outlook : Paramètres, Calendrier, Calendriers partagés, « Publier un calendrier », puis le lien ICS.</li>
          <li>Ailleurs : cherche « iCal », « ICS » ou « S&apos;abonner » dans les options de l&apos;agenda.</li>
        </ul>
      </details>
    </Section>
  );
}

function Linked({ c }: { c: LinkedCalendar }) {
  const { run, busy, error } = useAct();
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0">
        {c.name}
        <span className="block truncate text-[0.8125rem] text-brume">{error ?? (c.twin ? "Déjà lu par Google : tu peux retirer cette copie" : c.host)}</span>
      </span>
      <Remove small label={`Retirer l'agenda ${c.name}`} busy={busy} onConfirm={() => run(() => deleteCalendar(c.id))} />
    </li>
  );
}

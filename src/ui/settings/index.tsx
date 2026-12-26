"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useOptimistic, useState, useSyncExternalStore, useTransition } from "react";
import type { Ending } from "@/core/linking";
import type { Profile } from "@/core/types";
import { changeProfile } from "@/server/actions/settings";
import type { GoogleState } from "@/server/google/state";
import type { SpareState } from "@/server/spares";
import type { TelegramState } from "@/server/telegram/link";
import { canListenForName } from "@/voice/eveil";
import { engine, useEngine } from "../engine";
import { Choice, Field, Switch } from "../kit";
import { CityField } from "../cities";
import { Page, Section } from "../page";
import { Access, type OpenDevice } from "./access";
import { Alerts, type ClockState } from "./alerts";
import { Calendars, type LinkedCalendar } from "./calendars";
import { Computer } from "./computer";
import { Google } from "./google";
import { Installation } from "./installation";
import { Privacy } from "./privacy";
import { LookChoice } from "./look";
import { MyVoice } from "./my-voice";
import { SelfTest } from "./selftest";
import { Spares } from "./spares";
import { Telegram } from "./telegram";
import { VoiceChoice } from "./voice-choice";

export interface SettingsPageProps {
  profile: Profile;
  calendars: LinkedCalendar[];
  google: GoogleState;
  ending: Ending | null;
  telegram: TelegramState;
  spares: SpareState[];
  clock: ClockState;
  trial: boolean;
  devices: OpenDevice[];
  minCode: number;
}

const PLACES: [string, string][] = [
  ["toi", "Toi"],
  ["voix", "Voix"],
  ["caractere", "Caractère"],
  ["apparence", "Apparence"],
  ["conversation", "Conversation"],
  ["rappels", "Rappels"],
  ["google", "Google"],
  ["telegram", "Telegram"],
  ["agendas", "Autres agendas"],
  ["ordinateur", "Ordinateur"],
  ["secours", "IA de secours"],
  ["donnees", "Données"],
  ["acces", "Accès"],
  ["diagnostic", "Diagnostic"],
];

/** Every change is kept at once: there is no "save" button to forget. */
export function SettingsPage({ profile, calendars, google, ending, telegram, spares, clock, trial, devices, minCode }: SettingsPageProps) {
  const [p, show] = useOptimistic(profile, (x: Profile, c: Partial<Profile>) => ({ ...x, ...c }));
  const [, start] = useTransition();
  // Some parts only appear in the browser: a link to a part further down would otherwise miss it.
  useEffect(() => {
    const frame = requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, []);
  const change = (c: Partial<Profile>) =>
    start(async () => {
      show(c);
      try {
        const o = await changeProfile(c);
        if (!o.ok) engine.tell(o.error ?? "Ce réglage n'a pas été gardé.", "souci");
      } catch (e) {
        unstable_rethrow(e);
        engine.tell("Pas de réponse : ce réglage n'a pas été gardé. Vérifie ta connexion.", "souci");
      }
    });

  return (
    <Page title="Réglages">
      <div className="mt-6 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-14">
        <nav aria-label="Rubriques" className="-mx-5 overflow-x-auto px-5 [scrollbar-width:none] lg:mx-0 lg:px-0">
          <ul className="flex gap-5 lg:sticky lg:top-10 lg:flex-col lg:gap-0.5">
            {PLACES.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="block py-2 whitespace-nowrap text-brume hover:text-encre">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-6 space-y-14 lg:mt-0">
          <Installation />

          <Section id="toi" title="Toi">
            <div className="grid gap-5 sm:grid-cols-2">
              <TextSetting label="Prénom" value={p.name} max={60} required onSave={(name) => change({ name })} />
              <TextSetting label="Delta t'appelle" value={p.callMe} max={40} placeholder={p.name} onSave={(callMe) => change({ callMe })} />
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
                label="Delta accorde"
                value={p.grammar}
                options={[
                  { value: "m", label: "au masculin" },
                  { value: "f", label: "au féminin" },
                  { value: "n", label: "sans genre" },
                ]}
                onChange={(grammar) => change({ grammar })}
              />
              <CityField key={p.city.name + p.city.lat} value={p.city} onChange={(city) => change({ city })} />
            </div>
          </Section>

          <Section id="voix" title="Voix" note="Le changement s'entend dès la prochaine conversation. Tu peux aussi le demander à Delta : « Prends une voix plus grave ».">
            <VoiceChoice value={p.voice} name={p.callMe || p.name} tone={p.tone} onChange={(voice) => change({ voice })} />
            <Volume />
            <MyVoice />
          </Section>

          <Section id="caractere" title="Caractère">
            <div className="max-w-md space-y-6">
              <Trait label="Humour" low="sobre" high="complice" value={p.traits.humour} onSave={(humour) => change({ traits: { ...p.traits, humour } })} />
              <Trait label="Franchise" low="tout en douceur" high="sans détour" value={p.traits.candour} onSave={(candour) => change({ traits: { ...p.traits, candour } })} />
              <Trait label="Concision" low="prend son temps" high="va droit au but" value={p.traits.brevity} onSave={(brevity) => change({ traits: { ...p.traits, brevity } })} />
            </div>
            <div className="mt-8 border-y border-trait">
              <Switch
                label="Mode concentration"
                hint="Pour un esprit qui se disperse : la prochaine chose à faire d'abord, une petite étape à la fois, et un rappel de ce qui était en cours. Tu peux aussi dire « Mode concentration »."
                checked={p.focus}
                onChange={(focus) => change({ focus })}
              />
            </div>
            <div className="mt-6 max-w-md">
              <Choice
                label="Delta parle"
                value={p.tongue}
                options={[
                  { value: "fr", label: "toujours français" },
                  { value: "auto", label: "ma langue du moment" },
                ]}
                onChange={(tongue) => change({ tongue })}
              />
              <p className="mt-2 text-sm text-brume">Dans les deux cas, demande « Sers d&apos;interprète avec cette personne qui parle espagnol » : Delta redit chaque phrase dans l&apos;autre langue, jusqu&apos;à « Fin de la traduction ».</p>
            </div>
          </Section>

          <Section id="apparence" title="Apparence">
            <LookChoice value={p.look} onChange={(look) => change({ look })} />
          </Section>

          <Section id="conversation" title="Conversation">
            <div className="divide-y divide-trait border-y border-trait">
              <Switch
                label="Couper la parole à Delta en parlant"
                hint="À éteindre si Delta s'interrompt sans raison, par exemple sur haut-parleur dans une pièce bruyante. Un appui sur l'hologramme l'arrête toujours."
                checked={p.bargeIn}
                onChange={(bargeIn) => change({ bargeIn })}
              />
              <Switch label="Sons" hint="Un signal discret au réveil et à la mise en veille." checked={p.sounds} onChange={(sounds) => change({ sounds })} />
              <HandsFree />
            </div>
          </Section>

          <Alerts clock={clock} trial={trial} warnBefore={p.warnBefore} onWarn={(warnBefore) => change({ warnBefore })} />
          <Google google={google} ending={ending} trial={trial} speaks={p.health} onSpeaks={(health) => change({ health })} />
          <Telegram telegram={telegram} trial={trial} />
          <Calendars calendars={calendars} />
          <Computer />
          <Spares spares={spares} />
          <Privacy profile={p} onChange={change} />
          <Access devices={devices} minCode={minCode} />
          <SelfTest />
        </div>
      </div>
    </Page>
  );
}

/** Kept when leaving the field, or with Enter. */
function TextSetting({ label, value, max, placeholder, required = false, onSave }: { label: string; value: string; max: number; placeholder?: string; required?: boolean; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  // Delta may have changed it in the meantime, during a conversation.
  if (seen !== value) {
    setSeen(value);
    setText(value);
  }
  const save = () => {
    const v = text.trim();
    if (v === value) return;
    if (required && !v) setText(value);
    else onSave(v);
  };
  return (
    <Field label={label}>
      <input
        value={text}
        maxLength={max}
        placeholder={placeholder}
        autoComplete="off"
        className="champ"
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
    </Field>
  );
}

function Trait({ label, low, high, value, onSave }: { label: string; low: string; high: string; value: number; onSave: (v: number) => void }) {
  const [at, setAt] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setAt(value);
  }
  const save = () => at !== value && onSave(at);
  return (
    <label className="block">
      <span className="flex justify-between">
        {label}
        <span className="releve pt-1 text-brume">{at} %</span>
      </span>
      <input type="range" min={0} max={100} step={5} value={at} onChange={(e) => setAt(Number(e.target.value))} onPointerUp={save} onKeyUp={save} onBlur={save} className="mt-2 w-full" />
      <span className="mt-1 flex justify-between text-[0.8125rem] text-brume" aria-hidden>
        <span>{low}</span>
        <span>{high}</span>
      </span>
    </label>
  );
}

/** Kept on this device: a phone in a pocket and a computer on a desk do not need the same. */
function Volume() {
  const volume = useEngine((s) => s.volume);
  return (
    <label className="mt-8 block max-w-md">
      <span className="flex justify-between">
        Volume de sa voix, sur cet appareil
        <span className="releve pt-1 text-brume">{volume} %</span>
      </span>
      <input type="range" min={0} max={100} step={5} value={volume} onChange={(e) => engine.setVolume(Number(e.target.value))} className="mt-2 w-full" />
    </label>
  );
}

const never = () => () => {};

function HandsFree() {
  const on = useEngine((s) => s.handsFree);
  const can = useSyncExternalStore(never, canListenForName, () => false);
  if (!can) return null;
  return (
    <Switch
      label="Répondre à son nom"
      hint="Dis « Delta » et la conversation s'ouvre, sans rien toucher, tant que l'application est à l'écran. L'écoute du nom utilise la reconnaissance vocale de ton navigateur ; Chrome l'envoie à Google."
      checked={on}
      onChange={(x) => engine.handsFree(x)}
    />
  );
}

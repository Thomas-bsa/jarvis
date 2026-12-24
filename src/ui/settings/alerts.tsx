"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { startClock, stopClock } from "@/server/actions/automation";
import { Button, Field, Problem, Remove, useAct } from "../kit";
import { Section } from "../page";
import { ringHere, ringing, silenceHere, type Ringing } from "./device";

export interface ClockState {
  running: boolean;
  installed: boolean;
  /** Can the database itself keep time? */
  builtIn: boolean;
  address: string;
}

const WARNINGS = [0, 5, 10, 15, 30, 60];

interface AlertsProps {
  clock: ClockState;
  /** A preview deployment: phones and the clock must be tied to the real address. */
  trial: boolean;
  warnBefore: number;
  onWarn: (minutes: number) => void;
}

export function Alerts({ clock, trial, warnBefore, onWarn }: AlertsProps) {
  return (
    <Section id="rappels" title="Rappels" note={trial ? undefined : "Deux choses à allumer une fois, pour que Delta sonne même quand l'application est fermée."}>
      <div className="space-y-8">
        {trial ? (
          <p className="max-w-prose">
            Tu es dans une version d&apos;essai. Les notifications et l&apos;horloge s&apos;allumeront à l&apos;adresse définitive de Delta, après sa mise en ligne.
          </p>
        ) : (
          <>
            <Here />
            <Clock clock={clock} />
          </>
        )}
        <Field label="Prévenir avant un rendez-vous" className="max-w-xs">
          <select value={warnBefore} onChange={(e) => onWarn(Number(e.target.value))} className="champ">
            {WARNINGS.map((m) => (
              <option key={m} value={m} className="bg-nuit-3">
                {m ? `${m === 60 ? "1 heure" : `${m} minutes`} avant` : "Jamais"}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </Section>
  );
}

/** A small light: on, off, or waiting for something. */
function Light({ on, children }: { on: boolean; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2 text-sm">
      <span className={`size-2 rounded-full ${on ? "bg-sauge" : "border border-brume"}`} />
      {children}
    </span>
  );
}

const EXPLAIN: Record<Exclude<Ringing, "allume" | "eteint" | "attente">, string> = {
  impossible: "Ce navigateur ne sait pas recevoir de notifications. Essaie Safari sur iPhone, Chrome ou Edge ailleurs.",
  installer: "Sur iPhone et iPad, les notifications n'arrivent que dans l'application installée. Installe-la d'abord (en haut de cette page), puis reviens ici depuis son icône.",
  refuse: "Les notifications ont été refusées pour Delta. Autorise-les dans les réglages de l'appareil, puis recharge cette page.",
};

function Here() {
  const [state, setState] = useState<Ringing>("attente");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => {
    ringing().then(setState, () => setState("eteint"));
  }, []);

  const go = (work: () => Promise<Ringing>) => async () => {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      setState(await work());
    } catch (e) {
      setError((e as Error).message || "Les notifications n'ont pas pu être activées.");
    } finally {
      setBusy(false);
    }
  };
  const trial = async () => {
    setError(null);
    const res = await fetch("/api/notifications", { method: "PUT" }).catch(() => null);
    const sent = res?.ok ? ((await res.json()) as { sent: number }).sent : 0;
    if (sent) setSaid("Envoyée. Elle arrive dans quelques secondes.");
    else setError("L'envoi a échoué. Éteins puis rallume les notifications.");
  };

  return (
    <div>
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <div>
          <h3>Notifications sur cet appareil</h3>
          <Light on={state === "allume"}>{state === "allume" ? "Allumées" : state === "attente" ? "Vérification" : "Éteintes"}</Light>
        </div>
        {state === "eteint" && (
          <Button tone="plein" icon="cloche" busy={busy} onClick={go(ringHere)}>
            Allumer
          </Button>
        )}
        {state === "allume" && (
          <div className="flex gap-2">
            <Button onClick={() => void trial()}>Essayer</Button>
            <Button tone="nu" busy={busy} onClick={go(silenceHere)}>
              Éteindre
            </Button>
          </div>
        )}
      </div>
      {state !== "allume" && state !== "eteint" && state !== "attente" && <p className="mt-2 max-w-prose text-[0.9375rem] text-brume">{EXPLAIN[state]}</p>}
      {said && <p className="mt-2 text-sm text-sauge">{said}</p>}
      <Problem>{error}</Problem>
    </div>
  );
}

function Clock({ clock }: { clock: ClockState }) {
  const router = useRouter();
  const { run, busy, error } = useAct();
  const waiting = clock.installed && !clock.running;

  // The first knock comes within a minute: show it as soon as it does.
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => router.refresh(), 8000);
    const stop = setTimeout(() => clearInterval(timer), 4 * 60000);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [waiting, router]);

  return (
    <div>
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <div>
          <h3>Horloge de Delta</h3>
          <Light on={clock.running}>{clock.running ? "Elle bat" : waiting ? "Installée, premier battement dans la minute" : "Arrêtée"}</Light>
        </div>
        {clock.builtIn && !clock.installed && (
          <Button tone="plein" icon="minuteur" busy={busy} onClick={() => run(startClock)}>
            {busy ? "Installation" : "Démarrer"}
          </Button>
        )}
        {clock.installed && <Remove label="Arrêter" busy={busy} onConfirm={() => run(stopClock)} />}
      </div>
      <p className="mt-2 max-w-prose text-[0.9375rem] text-brume">
        {clock.builtIn ? "Elle vit dans ta base Supabase et réveille Delta à l'heure des rappels et des protocoles. Tant qu'elle bat, ta base gratuite ne s'endort pas." : "Sans Supabase, il faut un service extérieur pour réveiller Delta."}
      </p>
      <Problem>{error}</Problem>
      <details className="mt-2 text-[0.9375rem]" open={!clock.builtIn || Boolean(error)}>
        <summary className="w-fit text-brume hover:text-encre">Autre moyen : un service gratuit comme cron-job.org</summary>
        <p className="mt-2 max-w-prose text-brume">Crée une tâche qui ouvre cette adresse toutes les cinq minutes. Garde-la pour toi : elle contient une clé.</p>
        <Copy text={clock.address} />
      </details>
    </div>
  );
}

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="mt-2 flex items-center gap-2">
      <input readOnly value={text} onFocus={(e) => e.target.select()} aria-label="Adresse à appeler" className="champ font-mono !text-[0.8125rem]" />
      <Button
        icon={done ? "coche" : "copier"}
        onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 2000);
          });
        }}
      >
        {done ? "Copiée" : "Copier"}
      </Button>
    </div>
  );
}

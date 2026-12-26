"use client";

import { useState } from "react";
import { leave } from "@/server/actions/access";
import { closeOtherDevices, newCode } from "@/server/actions/settings";
import { engine } from "../engine";
import { Button, Field, Problem, Remove, useAct } from "../kit";
import { Section } from "../page";

export interface OpenDevice {
  label: string;
  seen: string;
  current: boolean;
}

export function Access({ devices, minCode }: { devices: OpenDevice[]; minCode: number }) {
  const { run, busy, error } = useAct();
  const [changing, setChanging] = useState(false);
  return (
    <Section id="acces" title="Accès">
      <ul className="divide-y divide-trait border-y border-trait">
        {devices.map((d, i) => (
          <li key={i} className="flex items-center justify-between gap-4 py-2.5">
            {d.label}
            <span className="text-sm text-brume">{d.current ? "cet appareil" : d.seen}</span>
          </li>
        ))}
      </ul>
      <Problem>{error}</Problem>
      {changing ? (
        <CodeForm minCode={minCode} onDone={() => setChanging(false)} />
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => setChanging(true)}>Changer de code</Button>
          {devices.length > 1 && <Remove label="Déconnecter les autres appareils" busy={busy} onConfirm={() => run(closeOtherDevices)} />}
          <Button
            tone="nu"
            icon="sortir"
            onClick={() => {
              engine.sleep();
              // A voice is not something to leave behind on a borrowed computer.
              engine.forgetVoice();
              void leave();
            }}
          >
            Se déconnecter
          </Button>
        </div>
      )}
    </Section>
  );
}

function CodeForm({ minCode, onDone }: { minCode: number; onDone: () => void }) {
  const { run, busy, error, said } = useAct();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  if (said) return <p className="mt-4 text-sauge">{said}</p>;
  return (
    <form
      className="mt-4 max-w-xs space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => newCode(current, next));
      }}
    >
      <Field label="Code actuel">
        <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoFocus autoComplete="current-password" className="champ" />
      </Field>
      <Field label="Nouveau code" hint={`Au moins ${minCode} caractères.`}>
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={minCode} maxLength={200} autoComplete="new-password" className="champ" />
      </Field>
      <Problem>{error}</Problem>
      <div className="flex gap-2">
        <Button type="submit" tone="plein" busy={busy}>
          Changer
        </Button>
        <Button tone="nu" onClick={onDone}>
          Annuler
        </Button>
      </div>
    </form>
  );
}

"use client";

import { useActionState, useEffect, useState, useSyncExternalStore } from "react";
import { openDoor, openWithPassage } from "@/server/actions/access";
import { engine } from "./engine";
import { Button, Field, Problem, useAct } from "./kit";

const never = () => () => {};
/** What follows the "#" stays on this device: it never travels in an address. */
const passage = () => /^#passage=([\w-]{43})$/.exec(location.hash)?.[1] ?? null;

export function Door({ known, min }: { known: boolean; min: number }) {
  const token = useSyncExternalStore(never, passage, () => null);
  const [byCode, setByCode] = useState(false);
  return known && token && !byCode ? <Passage token={token} onCode={() => setByCode(true)} /> : <Code known={known} min={min} />;
}

/** Brought here by the picture shown on another device. A tap, so that a mere preview of the link does not use it up. */
function Passage({ token, onCode }: { token: string; onCode: () => void }) {
  const { run, busy, error } = useAct();
  return (
    <div className="mt-3 space-y-7">
      <p className="text-brume">Tu viens d&apos;un autre appareil, où Delta est déjà ouvert.</p>
      <Problem>{error}</Problem>
      <div className="flex items-center justify-between gap-3">
        {!error && (
          <Button tone="plein" busy={busy} className="min-h-12 px-6" onClick={() => run(() => openWithPassage(token))}>
            {busy ? "Un instant" : "Ouvrir Delta ici"}
          </Button>
        )}
        <Button tone="nu" onClick={onCode}>
          Entrer mon code
        </Button>
      </div>
    </div>
  );
}

function Code({ known, min }: { known: boolean; min: number }) {
  const [state, send, busy] = useActionState(openDoor, { ok: true });
  const [shown, setShown] = useState(false);
  // Nobody lives here yet, or not any more.
  useEffect(() => {
    if (!known) engine.wipe();
  }, [known]);
  const type = shown ? "text" : "password";
  return (
    <form action={send} className="mt-7 space-y-4">
      {known && <p className="-mt-4 mb-7 text-brume">Entre ton code pour ouvrir Delta.</p>}
      <Field label={known ? "Ton code" : "Ton code d'accès"} hint={known ? undefined : `Au moins ${min} caractères. Une courte phrase est plus sûre qu'un mot.`}>
        <input name="code" type={type} required minLength={known ? 1 : min} maxLength={200} autoFocus autoComplete={known ? "current-password" : "new-password"} className="champ" />
      </Field>
      {!known && (
        <Field label="Le même, une seconde fois">
          <input name="encore" type={type} required maxLength={200} autoComplete="new-password" className="champ" />
        </Field>
      )}
      <Problem>{state.error}</Problem>
      <div className="flex items-center justify-between gap-3">
        <Button type="submit" tone="plein" busy={busy} className="min-h-12 px-6">
          {busy ? "Un instant" : known ? "Entrer" : "Créer mon accès"}
        </Button>
        <Button tone="nu" onClick={() => setShown(!shown)} aria-pressed={shown}>
          {shown ? "Masquer" : "Afficher"}
        </Button>
      </div>
    </form>
  );
}

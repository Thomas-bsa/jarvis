"use client";

import { useActionState, useEffect, useState } from "react";
import { openDoor } from "@/server/actions/access";
import { engine } from "./engine";
import { Button, Field, Problem } from "./kit";

export function Door({ known, min }: { known: boolean; min: number }) {
  const [state, send, busy] = useActionState(openDoor, { ok: true });
  const [shown, setShown] = useState(false);
  // Nobody lives here yet, or not any more.
  useEffect(() => {
    if (!known) engine.wipe();
  }, [known]);
  const type = shown ? "text" : "password";
  return (
    <form action={send} className="mt-7 space-y-4">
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

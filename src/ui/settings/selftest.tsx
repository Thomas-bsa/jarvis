"use client";

import { useState } from "react";
import { Icon } from "../icons";
import { Button } from "../kit";
import { Section } from "../page";

const PARTS: [string, string][] = [
  ["base", "Base de données"],
  ["memoire", "Mémoire"],
  ["cle", "Clé Gemini"],
  ["pensee", "Réflexion"],
  ["secours", "IA de secours"],
  ["voix", "Voix de lecture"],
  ["direct", "Conversation en direct"],
  ["horloge", "Horloge"],
  ["notifications", "Notifications"],
  ["web", "Recherche sur le web"],
  ["agenda", "Google Agenda"],
  ["courrier", "Gmail"],
  ["sante", "Google Health"],
  ["telegram", "Telegram"],
];

interface Result {
  ok: boolean;
  say: string;
}

/** Each part is tried for real, one after the other. */
export function SelfTest() {
  const [results, setResults] = useState<Record<string, Result | "essai">>({});
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    setResults({});
    for (const [id] of PARTS) {
      setResults((r) => ({ ...r, [id]: "essai" }));
      const result = await fetch(`/api/diagnostic?etape=${id}`)
        .then(async (res) => {
          const data = (await res.json()) as Result & { error?: string };
          return res.ok ? data : { ok: false, say: data.error ?? `Erreur ${res.status}` };
        })
        .catch(() => ({ ok: false, say: "Pas de réponse du serveur." }));
      setResults((r) => ({ ...r, [id]: result }));
    }
    setBusy(false);
  };

  return (
    <Section id="diagnostic" title="Diagnostic" note="Delta essaie chacun de ses organes, pour de vrai, et dit ce qui ne va pas.">
      <Button onClick={() => void start()} busy={busy}>
        {busy ? "Examen en cours" : "Lancer l'examen"}
      </Button>
      {Object.keys(results).length > 0 && (
        <ul className="mt-5 divide-y divide-trait border-y border-trait" aria-live="polite">
          {PARTS.map(([id, label]) => {
            const r = results[id];
            if (!r) return null;
            return (
              <li key={id} className="grid grid-cols-[1.25rem_1fr] gap-x-3 py-3 sm:grid-cols-[1.25rem_12rem_1fr]">
                {r === "essai" ? <span className="mt-2 size-2 animate-pouls rounded-full bg-glace" /> : <Icon name={r.ok ? "coche" : "fermer"} className={`mt-0.5 size-5 ${r.ok ? "text-sauge" : "text-braise"}`} />}
                <span>{label}</span>
                <span className="text-[0.9375rem] text-brume max-sm:col-start-2">{r === "essai" ? "…" : r.say}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

"use client";

import { useState, useSyncExternalStore } from "react";
import type { System } from "@/core/computer";
import { isPhone } from "@/voice/appareil";
import { FILES, downloadCompanion, forgetCompanion, hasCompanion, isSafari, orderComputer, systemHere, watchCompanion, type Obeyed } from "@/voice/compagnon";
import { Icon } from "../icons";
import { Button, Problem, Remove, useAct } from "../kit";
import { Section } from "../page";
import { CheckUp } from "../panels/computer";
import { Copy, Light } from "./parts";

type Place = System | "telephone" | "safari" | "autre";
const placeHere = (): Place => (isPhone() ? "telephone" : isSafari() ? "safari" : (systemHere() ?? "autre"));
const never = () => () => {};

/** What starts the last one downloaded, whatever number the browser added to its name. */
const LINES: Record<System, string> = {
  windows: 'powershell -ExecutionPolicy Bypass -File (Get-ChildItem "$HOME\\Downloads\\compagnon-delta*.ps1" | Sort-Object LastWriteTime | Select-Object -Last 1).FullName',
  mac: 'perl "$(ls -t ~/Downloads/compagnon-delta*.pl | head -1)"',
};

/** A small program that the owner starts, so that Delta can act on the computer around the browser. */
export function Computer() {
  const place = useSyncExternalStore<Place>(never, placeHere, () => "telephone");
  return (
    <Section
      id="ordinateur"
      title="Ton ordinateur"
      note="Mettre la musique en pause, régler le son et la luminosité, ouvrir une application ou un fichier, verrouiller la machine : une page web n'en a pas le droit. Il faut un petit programme que tu lances toi-même, le compagnon."
    >
      {place === "telephone" ? (
        <p className="max-w-prose">Ouvre cette page sur ton ordinateur : c&apos;est là que le compagnon s&apos;installe.</p>
      ) : place === "safari" ? (
        <p className="max-w-prose">Safari empêche une page de parler à ton Mac. Ouvre Delta dans Chrome, Edge ou Firefox, puis reviens ici.</p>
      ) : place === "autre" ? (
        <p className="max-w-prose">Le compagnon existe pour Windows et pour Mac.</p>
      ) : (
        <Companion system={place} />
      )}
    </Section>
  );
}

function Companion({ system }: { system: System }) {
  const known = useSyncExternalStore(watchCompanion, hasCompanion, () => false);
  const { run, busy, error } = useAct();
  const [asking, setAsking] = useState(false);
  const [seen, setSeen] = useState<Obeyed | null>(null);
  const fetchIt = () =>
    run(async () => {
      try {
        await downloadCompanion(system);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: (e as Error).message };
      }
    });
  const check = () => {
    setAsking(true);
    setSeen(null);
    void orderComputer("etat")
      .then(setSeen)
      .finally(() => setAsking(false));
  };

  return (
    <div className="space-y-6">
      <ol className="max-w-prose list-decimal space-y-5 pl-5 marker:text-brume">
        <li>
          <p>Télécharge le compagnon. Il est écrit pour ce navigateur, avec une clé que lui seul connaît.</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button tone={known ? "calme" : "plein"} icon="telecharger" busy={busy} onClick={fetchIt}>
              {known ? "Télécharger de nouveau" : system === "windows" ? "Télécharger pour Windows" : "Télécharger pour Mac"}
            </Button>
            <a href={`/compagnon/${system}.txt`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-glace hover:underline">
              Lire le programme <Icon name="dehors" className="size-4" />
            </a>
          </div>
          <Problem>{error}</Problem>
        </li>
        {system === "windows" ? (
          <li>
            <p>
              Dans le dossier Téléchargements, fais un clic droit sur <span className="font-mono text-[0.9375rem]">{FILES.windows}</span> (le plus récent, si tu en vois plusieurs), puis « Exécuter avec PowerShell ». Une fenêtre s&apos;ouvre : laisse-la
              ouverte, réduite si tu veux.
            </p>
            <p className="mt-2 text-sm text-brume">
              Ton navigateur ou Windows peut te demander confirmation : ton Delta vient d&apos;écrire ce fichier, aucune entreprise ne l&apos;a signé. Si le « Contrôle intelligent des applications » de Windows 11 le bloque, n&apos;insiste pas : cette protection
              vaut mieux que le compagnon.
            </p>
            <details className="mt-2 text-sm text-brume">
              <summary className="w-fit hover:text-encre">La fenêtre se referme aussitôt ?</summary>
              <p className="mt-2">Ouvre PowerShell depuis le menu Démarrer, puis colle cette ligne : la raison s&apos;affichera.</p>
              <Copy label="Ligne pour lancer le compagnon" text={LINES.windows} />
            </details>
          </li>
        ) : (
          <li>
            <p>Ouvre l&apos;application Terminal, colle cette ligne et appuie sur Entrée. Laisse ensuite la fenêtre ouverte, réduite si tu veux.</p>
            <Copy label="Ligne pour lancer le compagnon" text={LINES.mac} />
            <p className="mt-2 text-sm text-brume">Aux premiers ordres, macOS te demandera si Terminal peut commander Spotify ou Musique, et lire tes dossiers. La luminosité, elle, reste au clavier.</p>
          </li>
        )}
        <li>
          <p>Vérifie qu&apos;il répond. Ton navigateur te demandera si Delta peut accéder aux applications de cet appareil : il parle du compagnon.</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button tone={known ? "plein" : "calme"} busy={asking} disabled={!known} onClick={check}>
              Vérifier
            </Button>
            <span role="status">{seen?.state && <Light on>{`${seen.state.nom} répond${seen.state.systeme ? `, sous ${seen.state.systeme}` : ""}`}</Light>}</span>
          </div>
          {seen && !seen.ok && (
            <div className="mt-3 space-y-1">
              <Problem>{seen.message}</Problem>
              {(seen.refusal === "ferme" || seen.refusal === "demande") && <p className="text-sm text-brume">S&apos;il est bien ouvert, il vient peut-être d&apos;une autre adresse de Delta : télécharge-le de nouveau ici.</p>}
            </div>
          )}
          {seen?.state && (
            <div className="mt-3 border-y border-trait">
              <CheckUp state={seen.state} />
            </div>
          )}
        </li>
      </ol>

      {seen?.ok && (
        <p className="max-w-prose">
          Dis par exemple « Mets la musique en pause », « {system === "windows" ? "Luminosité à 60 %" : "Volume de l'ordinateur à 40 %"} », « Ouvre le fichier CV », « Comment va mon ordinateur ? » ou « Verrouille l&apos;ordinateur ».
        </p>
      )}
      <p className="max-w-prose text-[0.9375rem] text-brume">
        Le compagnon n&apos;obéit qu&apos;à ce navigateur, sur cet ordinateur, et ne connaît qu&apos;une liste fermée d&apos;ordres : il ne lit pas le contenu de tes fichiers et ne peut pas les modifier. Éteindre ou redémarrer demande toujours ton accord. Ferme sa
        fenêtre pour tout arrêter.
      </p>
      {known && (
        <Remove
          label="Oublier ce compagnon"
          onConfirm={() => {
            forgetCompanion();
            setSeen(null);
          }}
        />
      )}
    </div>
  );
}

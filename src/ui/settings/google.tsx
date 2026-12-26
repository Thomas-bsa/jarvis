"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ENDINGS, type Ending } from "@/core/linking";
import { list, plural } from "@/core/text";
import type { Profile } from "@/core/types";
import { cutLink, eraseHealthData, saveKeys, sendEvents, showCalendar, syncNow, turnWing, writeIn } from "@/server/actions/google";
import type { GoogleState } from "@/server/google/state";
import { Icon } from "../icons";
import { Button, Field, Problem, Remove, Switch, useAct, useLate } from "../kit";
import { Section } from "../page";
import { Copy, Light } from "./parts";

interface GoogleProps {
  google: GoogleState;
  /** How a visit to Google has just ended. */
  ending: Ending | null;
  /** A preview deployment: Google only sends back to the real address. */
  trial: boolean;
  /** May Delta speak of what Google Health measured? */
  speaks: boolean;
  onSpeaks: (on: Profile["health"]) => void;
}

export function Google({ google, ending, trial, speaks, onSpeaks }: GoogleProps) {
  const [again, setAgain] = useState(false);
  const { link } = google;
  const steps = !google.keys || again;
  const shown = useRef(steps);
  useEffect(() => {
    // The long list of steps has just folded up: stay with what comes next.
    if (shown.current && !steps) document.getElementById("google")?.scrollIntoView();
    shown.current = steps;
  }, [steps]);
  return (
    <Section id="google" title="Google" note="Delta lit et remplit ton Google Agenda, lit et prépare ton courrier Gmail, et suit ta santé avec Google Health. Rien ne passe par un autre service : le projet Google qui les relie n'appartient qu'à toi.">
      {trial ? (
        <p className="max-w-prose">Tu es dans une version d&apos;essai. Google se reliera à l&apos;adresse définitive de Delta, après sa mise en ligne.</p>
      ) : (
        <div className="space-y-8">
          {ending && <p className={ending === "ok" ? "text-sauge" : "text-braise"} role="status">{ENDINGS[ending]}</p>}
          {link ? <Linked google={google} link={link} speaks={speaks} onSpeaks={onSpeaks} /> : !steps && <Ready speaks={speaks} onSpeaks={onSpeaks} />}
          {steps && <Assistant google={google} onDone={() => setAgain(false)} />}
          {!steps && (
            <div className="space-y-3">
              <Trouble />
              <Button tone="nu" className="!px-0" onClick={() => setAgain(true)}>
                Revoir les étapes, ou changer les clés
              </Button>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

// ---------- The project at Google, once ----------

const CONSOLE = "https://console.cloud.google.com";

function Assistant({ google, onDone }: { google: GoogleState; onDone: () => void }) {
  const [id, setId] = useState("");
  const [secret, setSecret] = useState("");
  const [file, setFile] = useState<string | null>(null);
  const { run, busy, error } = useAct();
  return (
    <div className="space-y-6">
      <p className="max-w-prose">
        À faire une seule fois, en une dizaine de minutes, de préférence sur un ordinateur : tu crées chez Google un petit projet gratuit qui donne à Delta le droit de lire ton compte. Suis les étapes dans l&apos;ordre ; chaque lien ouvre la bonne page.
      </p>
      <ol className="space-y-6">
        <Step n={1} title="Crée le projet" link={`${CONSOLE}/projectcreate`}>
          Ouvre la page avec le compte Google où se trouvent ton agenda, ton courrier et ta santé. Nom du projet : Delta. Puis « Créer », et attends quelques secondes.
        </Step>
        <Step n={2} title="Allume l'agenda, le courrier et la santé" link={`${CONSOLE}/flows/enableapi?apiid=calendar-json.googleapis.com,gmail.googleapis.com,health.googleapis.com`}>
          Choisis le projet Delta, puis « Suivant » et « Activer ».
        </Step>
        <Step n={3} title="Présente Delta à Google" link={`${CONSOLE}/auth/overview`}>
          « Commencer » (ou « Premiers pas ») : nom de l&apos;application Delta, ton adresse e-mail, audience « Externe », encore ton adresse, accepte les règles, « Créer ».
        </Step>
        <Step n={4} title="Remplis sa carte de visite" link={`${CONSOLE}/auth/branding`}>
          Dans « Branding », colle ces trois valeurs, puis « Enregistrer ». N&apos;ajoute pas de logo : Google voudrait alors l&apos;examiner.
          <Labelled label="Page d'accueil de l'application" text={google.site} />
          <Labelled label="Lien vers les règles de confidentialité" text={`${google.site}/confidentialite`} />
          <Labelled label="Domaine autorisé" text={google.site.replace(/^https?:\/\//, "").replace(/:\d+$/, "")} />
        </Step>
        <Step n={5} title="Publie-la" link={`${CONSOLE}/auth/audience`}>
          Dans « Audience », « Publier l&apos;application », puis « Confirmer ». Personne d&apos;autre ne la verra ; sans cela, Google retirerait l&apos;autorisation au bout de sept jours.
        </Step>
        <Step n={6} title="Crée la clé" link={`${CONSOLE}/auth/clients/create`}>
          Type d&apos;application : « Application Web ». Sous « URI de redirection autorisés », ajoute cette adresse, au caractère près, puis « Créer ».
          <Labelled label="URI de redirection autorisé" text={google.back} />
        </Step>
        <Step n={7} title="Donne la clé à Delta">
          Google montre l&apos;identifiant et le code secret une seule fois : copie-les ici, ou ouvre le fichier JSON qu&apos;il propose de télécharger.
          <form
            className="mt-3 max-w-lg space-y-4 text-encre"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => saveKeys(file ?? id, secret), onDone);
            }}
          >
            {!file && (
              <>
                <Field label="Identifiant client">
                  <input value={id} onChange={(e) => setId(e.target.value)} required autoComplete="off" spellCheck={false} placeholder="….apps.googleusercontent.com" className="champ" />
                </Field>
                <Field label="Code secret du client">
                  <input value={secret} onChange={(e) => setSecret(e.target.value)} required type="password" autoComplete="off" placeholder="GOCSPX-…" className="champ" />
                </Field>
              </>
            )}
            <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-brume hover:text-encre has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-glace">
              <Icon name={file ? "coche" : "telecharger"} className={`size-4 ${file ? "text-sauge" : "rotate-180"}`} />
              {file ? "Fichier lu. En choisir un autre" : "Ouvrir plutôt le fichier JSON"}
              <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => void e.target.files?.[0]?.text().then(setFile)} />
            </label>
            <Problem>{error}</Problem>
            <div className="flex gap-2">
              <Button type="submit" tone="plein" busy={busy}>
                {busy ? "Google vérifie" : "Enregistrer les clés"}
              </Button>
              {google.keys && (
                <Button tone="nu" onClick={onDone}>
                  Fermer
                </Button>
              )}
            </div>
          </form>
        </Step>
      </ol>
      <Trouble />
    </div>
  );
}

function Step({ n, title, link, children }: { n: number; title: string; link?: string; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3">
      <span className="releve grid size-7 place-items-center rounded-full border border-trait-fort text-sm text-brume">{n}</span>
      <div>
        <h3 className="flex flex-wrap items-baseline gap-x-4">
          {title}
          {link && (
            <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[0.9375rem] text-glace hover:underline">
              Ouvrir la page <Icon name="dehors" className="size-4" />
            </a>
          )}
        </h3>
        <div className="mt-1 max-w-prose text-[0.9375rem] text-brume">{children}</div>
      </div>
    </li>
  );
}

const Labelled = ({ label, text }: { label: string; text: string }) => (
  <div className="mt-3 max-w-lg text-encre">
    <span className="text-sm text-brume">{label}</span>
    <Copy label={label} text={text} />
  </div>
);

const TROUBLES: [string, string][] = [
  ["« Google n'a pas validé cette application »", "C'est normal : c'est la tienne. Appuie sur « Paramètres avancés », puis « Accéder à Delta (non sécurisé) »."],
  ["« Erreur 400 : redirect_uri_mismatch »", "L'adresse de l'étape 6 n'est pas exactement la même. Ouvre ton client chez Google, recopie-la, enregistre, et attends une minute ou deux."],
  ["« Accès bloqué » ou « access_denied »", "L'application n'est pas publiée. Refais l'étape 5."],
  [
    "Le bouton « Publier l'application » est grisé",
    "Il manque une des trois valeurs de l'étape 4 : page d'accueil, règles de confidentialité, domaine autorisé. S'il reste grisé, ajoute ton adresse sous « Utilisateurs de test », sur la même page, et continue : Delta marchera, mais il faudra le relier chaque semaine.",
  ],
  ["Google Health ne donne rien", "Ouvre l'application Google Health sur ton téléphone, avec ce même compte, et termine l'inscription. Delta lit ce qu'elle contient."],
];

function Trouble() {
  return (
    <details className="text-[0.9375rem]">
      <summary className="w-fit text-brume hover:text-encre">En cas de souci</summary>
      <dl className="mt-3 max-w-prose space-y-3">
        {TROUBLES.map(([title, text]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd className="text-brume">{text}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

// ---------- The account ----------

const NAMES = { agenda: "ton agenda", courrier: "ton courrier", sante: "ta santé" };

/** A plain link: it leaves for Google, and nothing must fetch it in advance. */
function Leave({ wings, tone = "plein", children }: { wings: string[]; tone?: "plein" | "calme"; children: React.ReactNode }) {
  return (
    <a
      href={`/api/google/relier?quoi=${wings.join()}`}
      className={`inline-flex min-h-10 items-center gap-2 rounded-[10px] px-4 text-[0.9375rem] ${tone === "plein" ? "bg-glace font-medium text-nuit hover:bg-white" : "border border-trait-fort hover:border-glace hover:text-glace"}`}
    >
      {children}
    </a>
  );
}

const SPEAKS = "Dans vos conversations et ses messages. Avec une clé Gemini gratuite, Google peut relire ce qui lui est envoyé : éteins ce réglage si cela te gêne, tes courbes restent.";

const MAIL = "Delta lit et cherche dans Gmail, prépare tes messages, et n'envoie rien sans ton oui.";

function Ready({ speaks, onSpeaks }: Pick<GoogleProps, "speaks" | "onSpeaks">) {
  const [agenda, setAgenda] = useState(true);
  const [courrier, setCourrier] = useState(true);
  const [sante, setSante] = useState(true);
  const wings = [agenda && "agenda", courrier && "courrier", sante && "sante"].filter((w) => w !== false);
  return (
    <div className="space-y-5">
      <Light on={false}>Clés enregistrées. Il reste à relier ton compte</Light>
      <div className="divide-y divide-trait border-y border-trait">
        <Switch label="Mon agenda" hint="Delta lit tes rendez-vous, en ajoute, les déplace et les supprime quand tu le demandes." checked={agenda} onChange={setAgenda} />
        <Switch label="Mon courrier" hint={MAIL} checked={courrier} onChange={setCourrier} />
        <Switch label="Ma santé" hint="Sommeil, pas, cœur, sport et poids, en lecture seule." checked={sante} onChange={setSante} />
        {sante && <Switch label="Delta peut parler de ma santé" hint={SPEAKS} checked={speaks} onChange={onSpeaks} />}
      </div>
      <p className="max-w-prose text-[0.9375rem] text-brume">
        Google va prévenir qu&apos;il n&apos;a pas validé l&apos;application : c&apos;est la tienne, tu peux continuer. Appuie sur « Paramètres avancés », puis « Accéder à Delta (non sécurisé) », et coche toutes les cases.
      </p>
      {wings.length > 0 && <Leave wings={wings}>Relier mon compte Google</Leave>}
    </div>
  );
}

function Linked({ google, link, speaks, onSpeaks }: { google: GoogleState; link: NonNullable<GoogleState["link"]> } & Pick<GoogleProps, "speaks" | "onSpeaks">) {
  const { run, busy, error } = useAct();
  const wings = [link.agenda && "agenda", link.courrier && "courrier", link.sante && "sante"].filter((w) => w !== false);
  const again = wings.length ? wings : ["agenda", "courrier", "sante"];
  return (
    <div className="space-y-8">
      <div>
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
          <Light on trouble={Boolean(link.cut)}>{link.cut ? "Autorisation perdue" : `Compte relié ${link.since}`}</Light>
          <div className="flex gap-2">
            <Leave wings={again} tone={link.cut || link.missing.length || link.ends !== null ? "plein" : "calme"}>
              Relier de nouveau
            </Leave>
            <Remove label="Débrancher" busy={busy} onConfirm={() => run(cutLink)} />
          </div>
        </div>
        {link.cut && <p className="mt-2 max-w-prose text-[0.9375rem] text-braise">{link.cut} Relie ton compte de nouveau : deux appuis suffisent.</p>}
        {!link.cut && link.missing.length > 0 && (
          <p className="mt-2 max-w-prose text-[0.9375rem] text-braise">
            Une case est restée vide chez Google pour {list(link.missing.map((w) => NAMES[w]))}. Relie de nouveau ton compte et coche-les toutes.
          </p>
        )}
        {!link.cut && link.ends !== null && (
          <p className="mt-2 max-w-prose text-[0.9375rem] text-ambre">
            Google retirera l&apos;autorisation {link.ends > 1 ? `dans ${link.ends} jours` : "très bientôt"} : l&apos;application n&apos;est pas publiée. Refais l&apos;étape 5, puis relie de nouveau.
          </p>
        )}
        <Problem>{error}</Problem>
      </div>
      {!link.cut && <Agenda google={google} on={link.agenda} />}
      {!link.cut && <Mail on={link.courrier} open={link.mail} wings={wings} />}
      {!link.cut && <Health health={google.health} on={link.sante} speaks={speaks} onSpeaks={onSpeaks} />}
    </div>
  );
}

/** Whoever linked their account before Gmail existed here has to pass by Google once more. */
function Mail({ on, open, wings }: { on: boolean; open: boolean; wings: string[] }) {
  const { run, error } = useAct();
  return (
    <div>
      {open ? (
        <Switch label="Gmail" hint={MAIL} checked={on} onChange={(x) => run(() => turnWing("courrier", x))} />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="max-w-prose">
            <p>Gmail</p>
            <p className="text-sm text-brume">
              {MAIL} Active d&apos;abord{" "}
              <a href={`${CONSOLE}/flows/enableapi?apiid=gmail.googleapis.com`} target="_blank" rel="noreferrer" className="text-glace hover:underline">
                Gmail dans ton projet Google
              </a>
              , puis relie ton compte de nouveau.
            </p>
          </div>
          <Leave wings={[...new Set([...wings, "courrier"])]} tone="calme">
            Ajouter Gmail
          </Leave>
        </div>
      )}
      <Problem>{error}</Problem>
    </div>
  );
}

/** Among the others, the account's own calendar needs a name of its own. */
const nameOf = (c: GoogleState["calendars"][number]) => (c.main ? "Agenda principal" : c.name);

function Agenda({ google, on }: { google: GoogleState; on: boolean }) {
  const { run, busy, error, said } = useAct();
  useLate(Boolean(google.trouble?.late), google);
  const places = google.calendars.filter((c) => c.writable);
  const target = google.calendars.find((c) => c.id === google.target);
  return (
    <div>
      <Switch label="Google Agenda" hint="Dans Journée, dans tes rappels et dans vos conversations." checked={on} onChange={(x) => run(() => turnWing("agenda", x))} />
      {on && google.trouble && <Refusal say={google.trouble.say} link={google.trouble.link} />}
      {on && google.calendars.length > 0 && (
        <div className="mt-2 space-y-5 border-l border-trait pl-4">
          {google.calendars.length > 1 && (
            <ul>
              {google.calendars.map((c) => (
                <li key={c.id}>
                  <Switch label={nameOf(c)} hint={c.writable ? undefined : "Lecture seule"} checked={c.shown} onChange={(x) => run(() => showCalendar(c.id, x))} />
                </li>
              ))}
            </ul>
          )}
          <Field label="Les nouveaux événements vont dans" className="max-w-xs">
            <select value={google.target} disabled={busy} onChange={(e) => run(() => writeIn(e.target.value))} className="champ">
              {places.map((c) => (
                <option key={c.id} value={c.id} className="bg-nuit-3">
                  {nameOf(c)}
                </option>
              ))}
              <option value="delta" className="bg-nuit-3">
                Delta seulement
              </option>
            </select>
          </Field>
          {google.own > 0 && target && (
            <div>
              <p className="max-w-prose text-[0.9375rem] text-brume">
                {plural(google.own, "événement n'existe", "événements n'existent")} que dans Delta. Envoyés dans « {nameOf(target)} », tu les verras aussi sur ton téléphone.
              </p>
              <Button className="mt-2" busy={busy} onClick={() => run(sendEvents)}>
                {google.own > 1 ? "Les envoyer dans Google" : "L'envoyer dans Google"}
              </Button>
            </div>
          )}
        </div>
      )}
      {said && <p className="mt-2 text-sm text-sauge">{said}</p>}
      <Problem>{error}</Problem>
    </div>
  );
}

function Health({ health, on, speaks, onSpeaks }: { health: GoogleState["health"]; on: boolean } & Pick<GoogleProps, "speaks" | "onSpeaks">) {
  const router = useRouter();
  const { run, busy, error } = useAct();
  const first = on && !health.last && !health.trouble;

  // The first reading brings months back: show it as soon as it lands.
  useEffect(() => {
    if (!first) return;
    const timer = setInterval(() => router.refresh(), 5000);
    const stop = setTimeout(() => clearInterval(timer), 3 * 60000);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [first, router]);

  return (
    <div>
      <Switch label="Google Health" hint="Sommeil, pas, cœur, sport et poids, dans la page Santé." checked={on} onChange={(x) => run(() => turnWing("sante", x))} />
      {on && (
        <div className="mt-2 space-y-3 border-l border-trait pl-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={`text-[0.9375rem] text-brume ${first ? "animate-pouls" : ""}`}>
              {first ? "Première lecture en cours, quelques secondes." : `${health.last ? `Lu ${health.last}. ` : ""}${plural(health.days, "jour gardé", "jours gardés")}.`}
            </p>
            {!first && (
              <Button busy={busy} onClick={() => run(syncNow)}>
                {busy ? "Lecture" : "Relire maintenant"}
              </Button>
            )}
          </div>
          {health.trouble && !error && <Refusal say={health.trouble} link={health.link} />}
          <Switch label="Delta peut parler de ma santé" hint={SPEAKS} checked={speaks} onChange={onSpeaks} />
        </div>
      )}
      {health.days > 0 && (
        <div className="mt-2">
          <Remove label="Effacer mes données de santé" busy={busy} onConfirm={() => run(eraseHealthData)} />
        </div>
      )}
      <Problem>{error}</Problem>
    </div>
  );
}

const Refusal = ({ say, link }: { say: string; link: string | null }) => (
  <p className="mt-2 max-w-prose text-[0.9375rem] text-braise">
    {say}{" "}
    {link && (
      <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-glace hover:underline">
        Ouvrir la page <Icon name="dehors" className="size-4" />
      </a>
    )}
  </p>
);

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState } from "react";
import { clock, dayOf, daysWords, nearDay } from "@/core/time";
import type { Connection, Local, Protocol } from "@/core/types";
import {
  deleteConnection, deleteProtocol, deleteWatch, lookNow, saveConnection, saveProtocol, saveWatch, switchProtocol, switchWatch, tryConnection, type WatchDraft,
} from "@/server/actions/automation";
import { ProtocolDoor, SiriDoor } from "./doors";
import { engine } from "./engine";
import { Icon } from "./icons";
import { Button, Choice, Field, IconButton, Problem, Remove, Sheet, Switch, useAct } from "./kit";
import { Nothing, Page, Section } from "./page";

type KnownProtocol = Protocol & { id: string; next: Local | null };
/** Moments of a day that deserve their own protocol. */
const MOMENTS: { label: string; fill: Partial<Protocol> }[] = [
  {
    label: "Je pars",
    fill: { name: "Départ", phrase: "je pars", instruction: "Dis-moi le temps qu'il fera d'ici ce soir et s'il me faut un parapluie ou un manteau. Donne mon prochain rendez-vous, avec son lieu et l'heure à laquelle partir. Rappelle-moi ce que je ne dois pas oublier, d'après mes listes et mes rappels." },
  },
  {
    label: "Je rentre",
    fill: { name: "Retour", phrase: "je rentre", instruction: "Accueille-moi en une phrase. Dis ce qui reste à faire ce soir, les messages importants que je n'ai pas lus s'il y en a, et ce qui commence demain matin. S'il existe une connexion pour les lumières, allume-les." },
  },
  {
    label: "Au travail",
    fill: { name: "Travail", phrase: "je suis au travail", instruction: "Donne mes rendez-vous du jour, puis les trois choses les plus pressées de mes listes. Demande par laquelle je commence, et lance un minuteur de vingt-cinq minutes quand je réponds." },
  },
  {
    label: "En voiture",
    fill: { name: "Voiture", phrase: "je suis en voiture", instruction: "Je conduis : phrases très courtes, rien à regarder. Dis où est mon prochain rendez-vous et à quelle heure, puis prépare l'itinéraire. Ensuite, note ce que je te dicte sans me faire répéter." },
  },
  {
    label: "Au lit",
    fill: { name: "Nuit", phrase: "je vais dormir", instruction: "Dis à quelle heure commence demain et ce qui m'attend, en deux phrases. Demande si j'ai quelque chose en tête à noter, et range-le. S'il existe une connexion pour les lumières, éteins-les. Puis souhaite-moi bonne nuit et termine." },
  },
  {
    label: "Sport",
    fill: { name: "Sport", phrase: "je vais courir", instruction: "Dis le temps qu'il fait dehors et s'il vaut mieux attendre. Donne ma dernière séance et mes pas du jour si tu les connais. Encourage-moi en une phrase." },
  },
];
type KnownConnection = Connection & { id: string };
interface KnownWatch {
  id: string;
  what: string;
  page: string | null;
  every: number;
  once: boolean;
  active: boolean;
  known: string;
  news: string;
  last: Local | null;
  newsAt: Local | null;
  failures: number;
}

export interface ProtocolsPageProps {
  now: Local;
  /** Does the clock run, so that scheduled protocols really start? */
  clock: boolean;
  protocols: KnownProtocol[];
  watches: KnownWatch[];
  connections: KnownConnection[];
  /** Public address of Delta, and the one where Siri may talk to it. */
  site: string;
  talkDoor: string | null;
}

export function ProtocolsPage({ now, clock: ticking, protocols, watches, connections, site, talkDoor }: ProtocolsPageProps) {
  const [protocol, setProtocol] = useState<KnownProtocol | "new" | null>(null);
  const [connection, setConnection] = useState<KnownConnection | "new" | null>(null);
  const [watch, setWatch] = useState<KnownWatch | "new" | null>(null);
  const scheduled = protocols.some((p) => p.time && p.active) || watches.some((w) => w.active);
  return (
    <Page
      title="Protocoles"
      note="Des suites d'actions que Delta exécute quand tu le demandes, quand tu dis une phrase, à une heure fixe, ou quand ton téléphone le décide."
      action={
        <Button tone="plein" icon="plus" onClick={() => setProtocol("new")} className="max-sm:!px-3" aria-label="Nouveau protocole">
          <span className="max-sm:hidden">Protocole</span>
        </Button>
      }
    >
      {scheduled && !ticking && (
        <p className="mt-5 flex items-center gap-2 text-[0.9375rem] text-ambre">
          <Icon name="cloche" className="size-[1.125rem]" />
          <span>
            L&apos;horloge de Delta n&apos;est pas activée : rien ne partira à l&apos;heure.{" "}
            <Link href="/reglages#rappels" className="underline underline-offset-3">
              L&apos;activer
            </Link>
          </span>
        </p>
      )}

      <ul className="mt-6 divide-y divide-trait border-y border-trait">
        {protocols.map((p) => (
          <Row key={p.id} p={p} now={now} onEdit={() => setProtocol(p)} />
        ))}
      </ul>
      {!protocols.length && <Nothing>Aucun protocole. Crée le premier, ou dis à Delta : « Crée un protocole Départ qui me dit la météo et ce que je ne dois pas oublier ».</Nothing>}

      <Section
        id="veilles"
        className="mt-14"
        title="Veilles"
        note="Ce que Delta surveille sur le web à ta place. Il ne te prévient que si ça change : une baisse de prix, une date annoncée, un résultat."
        action={
          <Button icon="plus" onClick={() => setWatch("new")}>
            Ajouter
          </Button>
        }
      >
        {watches.length > 0 && (
          <ul className="divide-y divide-trait border-y border-trait">
            {watches.map((w) => (
              <WatchRow key={w.id} w={w} now={now} onEdit={() => setWatch(w)} />
            ))}
          </ul>
        )}
      </Section>

      <Section id="siri" className="mt-14" title="Parler à Delta sans ouvrir l'application" note="Avec Siri, le bouton Action de l'iPhone ou un raccourci Android : tu dictes une phrase, et Delta répond de sa voix. Une page web ne peut pas écouter en permanence ; ton téléphone, si.">
        <SiriDoor door={talkDoor} site={site} />
      </Section>

      <Section
        className="mt-14"
        title="Connexions"
        note="Ce que Delta peut déclencher chez toi ou en ligne : une lampe, un scénario de la maison, un script. Il suffit d'une adresse à appeler (webhook). Ensuite, dis « Allume le salon »."
        action={
          <Button icon="plus" onClick={() => setConnection("new")}>
            Ajouter
          </Button>
        }
      >
        {connections.length > 0 && (
          <ul className="divide-y divide-trait border-y border-trait">
            {connections.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-3">
                <Icon name="prise" className="size-5 text-brume" />
                <span className="min-w-0 flex-1">
                  {c.name}
                  <span className="block truncate text-[0.8125rem] text-brume">{c.description || new URL(c.url).hostname}</span>
                </span>
                <TryConnection c={c} />
                <IconButton icon="crayon" label={`Modifier ${c.name}`} onClick={() => setConnection(c)} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {protocol && (
        <Sheet title={protocol === "new" ? "Nouveau protocole" : `Protocole ${protocol.name}`} onClose={() => setProtocol(null)}>
          <ProtocolForm p={protocol === "new" ? null : (protocols.find((x) => x.id === protocol.id) ?? protocol)} site={site} onDone={() => setProtocol(null)} />
        </Sheet>
      )}
      {watch && (
        <Sheet title={watch === "new" ? "Nouvelle veille" : "Veille"} onClose={() => setWatch(null)}>
          <WatchForm w={watch === "new" ? null : watch} onDone={() => setWatch(null)} />
        </Sheet>
      )}
      {connection && (
        <Sheet title={connection === "new" ? "Nouvelle connexion" : connection.name} onClose={() => setConnection(null)}>
          <ConnectionForm c={connection === "new" ? null : connection} onDone={() => setConnection(null)} />
        </Sheet>
      )}
    </Page>
  );
}

function Row({ p, now, onEdit }: { p: KnownProtocol; now: Local; onEdit: () => void }) {
  const router = useRouter();
  const { run, error } = useAct();
  const [active, setActive] = useOptimistic(p.active);
  const next = p.next && active ? `. Prochain départ ${nearDay(dayOf(p.next), dayOf(now))}` : "";
  return (
    <li className="flex items-start gap-3 py-4">
      <button
        type="button"
        aria-label={`Lancer le protocole ${p.name}`}
        title="Lancer maintenant"
        onPointerEnter={() => engine.prepare()}
        onClick={() => {
          void engine.wake({ say: `Lance le protocole « ${p.name} ».` });
          router.push("/");
        }}
        className="grid size-12 shrink-0 place-items-center rounded-full border border-trait-fort text-glace transition-colors hover:border-glace hover:bg-glace/10"
      >
        <Icon name="lecture" />
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={onEdit} className="group block w-full text-left">
          <span className="font-serif text-xl leading-tight group-hover:text-glace">{p.name}</span>
          <span className="mt-0.5 line-clamp-2 text-sm text-brume">{p.instruction}</span>
        </button>
        <p className="mt-1.5 text-[0.8125rem] text-brume">
          {p.time ? (
            <span className={active ? "text-ambre" : "line-through"}>
              À {clock(p.time)}, {daysWords(p.days)}
              {next}
            </span>
          ) : p.phrase ? (
            <>
              Quand tu dis <span className="text-encre">« {p.phrase} »</span>
            </>
          ) : (
            "À la demande"
          )}
          {p.time && p.phrase && <span>, ou quand tu dis « {p.phrase} »</span>}
          {p.door && <span>. Joignable de l&apos;extérieur</span>}
        </p>
        {error && <p className="text-sm text-braise">{error}</p>}
      </div>
      {p.time && (
        <Switch
          name={`Départ automatique de ${p.name}`}
          checked={active}
          onChange={(on) =>
            run(() => {
              setActive(on);
              return switchProtocol(p.id, on);
            })
          }
        />
      )}
    </li>
  );
}

const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const FULL = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

function ProtocolForm({ p, site, onDone }: { p: KnownProtocol | null; site: string; onDone: () => void }) {
  const [x, setX] = useState<Protocol>(() =>
    p ? { name: p.name, phrase: p.phrase ?? "", instruction: p.instruction, time: p.time, days: p.days, active: p.active } : { name: "", phrase: "", instruction: "", time: null, days: [1, 2, 3, 4, 5], active: true }
  );
  const { run, busy, error } = useAct();
  const toggle = (d: number) => setX({ ...x, days: x.days.includes(d) ? x.days.filter((y) => y !== d) : [...x.days, d] });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveProtocol(p?.id ?? null, x), onDone);
      }}
    >
      {!p && (
        <div>
          <p className="mb-1.5 text-sm text-brume">Partir d&apos;un moment de la journée</p>
          <div className="flex flex-wrap gap-1.5">
            {MOMENTS.map((m) => (
              <Button key={m.label} onClick={() => setX({ ...x, ...m.fill })}>
                {m.label}
              </Button>
            ))}
          </div>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom">
          <input value={x.name} onChange={(e) => setX({ ...x, name: e.target.value })} required maxLength={60} autoFocus={!p} placeholder="Départ" className="champ" />
        </Field>
        <Field label="Quand je dis (facultatif)">
          <input value={x.phrase ?? ""} onChange={(e) => setX({ ...x, phrase: e.target.value })} maxLength={80} placeholder="je pars" className="champ" />
        </Field>
      </div>
      <Field label="Ce que Delta doit faire" hint="Écris comme tu le dirais. Delta peut consulter ta journée, la météo, les nouvelles, tes listes, lancer un minuteur ou une connexion.">
        <textarea value={x.instruction} onChange={(e) => setX({ ...x, instruction: e.target.value })} required rows={5} maxLength={2000} placeholder="Dis-moi la météo, ce que j'ai aujourd'hui, et ce que je ne dois pas oublier d'emporter." className="champ" />
      </Field>
      <Switch
        label="Départ automatique"
        hint="Delta prépare un message à l'heure choisie et t'envoie une notification."
        checked={x.time !== null}
        onChange={(on) => setX({ ...x, time: on ? "07:15" : null, active: true })}
      />
      {x.time !== null && (
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Heure">
            <input type="time" value={x.time} required onChange={(e) => setX({ ...x, time: e.target.value })} className="champ !w-32" />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-sm text-brume">Jours</legend>
            <div className="flex flex-wrap gap-1">
              {DAYS.map((d, i) => (
                <label key={d} className="grid h-[2.875rem] w-11 place-items-center rounded-[10px] border border-trait text-sm text-brume has-checked:border-glace has-checked:text-glace has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-glace">
                  <input type="checkbox" className="sr-only" checked={x.days.includes(i + 1)} onChange={() => toggle(i + 1)} aria-label={FULL[i]} />
                  <span aria-hidden>{d}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      )}
      <Problem>{error}</Problem>
      <div className="flex flex-wrap gap-2 pt-1">
        <Button type="submit" tone="plein" busy={busy}>
          Enregistrer
        </Button>
        {p && <Remove label="Supprimer" busy={busy} onConfirm={() => run(() => deleteProtocol(p.id), onDone)} />}
      </div>
      {p && <ProtocolDoor id={p.id} name={p.name} door={p.door ?? null} site={site} />}
    </form>
  );
}

const RHYTHMS = [
  { value: 1, label: "Heure" },
  { value: 3, label: "3 heures" },
  { value: 6, label: "6 heures" },
  { value: 12, label: "12 heures" },
  { value: 24, label: "Jour" },
  { value: 168, label: "Semaine" },
];
const rhythm = (h: number) => (h === 1 ? "toutes les heures" : h === 24 ? "chaque jour" : h === 168 ? "chaque semaine" : `toutes les ${h} heures`);

function WatchRow({ w, now, onEdit }: { w: KnownWatch; now: Local; onEdit: () => void }) {
  const { run, busy, error, said } = useAct();
  const [active, setActive] = useOptimistic(w.active);
  const moment = (at: Local) => `${nearDay(dayOf(at), dayOf(now))} à ${clock(at.slice(11, 16))}`;
  return (
    <li className="flex items-start gap-3 py-4">
      <Icon name="oeil" className="mt-1 size-5 shrink-0 text-brume" />
      <div className="min-w-0 flex-1">
        <button type="button" onClick={onEdit} className="block w-full text-left leading-snug hover:text-glace">
          {w.what}
        </button>
        {w.news && w.newsAt && (
          <p className="mt-1 text-sm text-ambre">
            {w.news} <span className="text-brume">({moment(w.newsAt)})</span>
          </p>
        )}
        {w.known && w.known !== w.news && <p className="mt-1 text-sm text-brume">{w.known}</p>}
        <p className="mt-1 text-[0.8125rem] text-brume/80">
          <span className="inline-block first-letter:uppercase">{rhythm(w.every)}</span>
          {w.last ? `. Vu ${moment(w.last)}` : active ? ". Premier regard en cours" : ""}
          {w.failures > 1 && active && ". Les derniers essais n'ont pas répondu"}
        </p>
        <p role="status" className={`text-sm ${error ? "text-braise" : "text-sauge"}`}>
          {error ?? said}
        </p>
      </div>
      <IconButton icon="retourner" label="Regarder maintenant" disabled={busy} onClick={() => run(() => lookNow(w.id))} className={busy ? "animate-pouls" : ""} />
      <Switch
        name={`Surveiller : ${w.what}`}
        checked={active}
        onChange={(on) =>
          run(() => {
            setActive(on);
            return switchWatch(w.id, on);
          })
        }
      />
    </li>
  );
}

function WatchForm({ w, onDone }: { w: KnownWatch | null; onDone: () => void }) {
  const [x, setX] = useState<WatchDraft>({ what: w?.what ?? "", page: w?.page ?? "", every: w?.every ?? 6, once: w?.once ?? false });
  const { run, busy, error } = useAct();
  const change = (y: Partial<WatchDraft>) => setX({ ...x, ...y });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveWatch(w?.id ?? null, x), onDone);
      }}
    >
      <Field label="Ce qu'il faut surveiller" hint="Une phrase complète, avec la condition s'il y en a une.">
        <textarea value={x.what} onChange={(e) => change({ what: e.target.value })} required rows={2} maxLength={300} autoFocus={!w} placeholder="Le prix du casque Sony WH-1000XM6 passe sous 300 euros" className="champ" />
      </Field>
      <Field label="Une page précise (facultatif)" hint="Sans adresse, Delta cherche sur tout le web.">
        <input value={x.page} onChange={(e) => change({ page: e.target.value })} inputMode="url" autoComplete="off" spellCheck={false} maxLength={2000} placeholder="https://" className="champ" />
      </Field>
      <Choice label="Regarder à chaque" value={x.every} options={RHYTHMS} onChange={(every) => change({ every })} />
      <Switch label="Une seule fois" hint="La veille s'arrête dès que c'est arrivé." checked={x.once} onChange={(once) => change({ once })} />
      <Problem>{error}</Problem>
      <div className="flex flex-wrap gap-2 pt-1">
        <Button type="submit" tone="plein" busy={busy}>
          Surveiller
        </Button>
        {w && <Remove label="Supprimer" busy={busy} onConfirm={() => run(() => deleteWatch(w.id), onDone)} />}
      </div>
    </form>
  );
}

function TryConnection({ c }: { c: KnownConnection }) {
  const { run, busy, error, said } = useAct();
  const [value, setValue] = useState<string | null>(null);
  const asks = `${c.url}${c.body}`.includes("{valeur}");
  const go = (v: string) => run(() => tryConnection(c.id, v), () => setValue(null));
  if (value !== null) {
    return (
      <form
        className="flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          go(value);
        }}
      >
        <input value={value} onChange={(e) => setValue(e.target.value)} autoFocus aria-label="Valeur à transmettre" placeholder="Valeur" className="champ !w-28" />
        <IconButton type="submit" icon="lecture" label="Envoyer" disabled={busy} />
      </form>
    );
  }
  return (
    <>
      <span role="status" className={`max-w-40 truncate text-[0.8125rem] ${error ? "text-braise" : "text-sauge"}`} title={error ?? said ?? undefined}>
        {error ?? (said ? "Ça marche" : "")}
      </span>
      <Button busy={busy} onClick={() => (asks ? setValue("") : go(""))}>
        Essayer
      </Button>
    </>
  );
}

const MODELS: { label: string; fill: Partial<Connection> }[] = [
  { label: "Home Assistant", fill: { url: "https://ta-maison.exemple/api/webhook/identifiant", method: "POST", body: '{"valeur": "{valeur}"}' } },
  { label: "IFTTT", fill: { url: "https://maker.ifttt.com/trigger/evenement/with/key/ta-cle", method: "POST", body: '{"value1": "{valeur}"}' } },
  { label: "Make, Zapier, n8n", fill: { url: "https://", method: "POST", body: '{"valeur": "{valeur}"}' } },
  { label: "Notification ntfy", fill: { url: "https://ntfy.sh/ton-sujet-secret", method: "POST", body: "{valeur}" } },
];

const EMPTY: Connection = { name: "", description: "", url: "", method: "POST", body: "", header: "" };

function ConnectionForm({ c, onDone }: { c: KnownConnection | null; onDone: () => void }) {
  const [x, setX] = useState<Connection>(() => (c ? { name: c.name, description: c.description, url: c.url, method: c.method, body: c.body, header: c.header } : EMPTY));
  const { run, busy, error } = useAct();
  const change = (y: Partial<Connection>) => setX({ ...x, ...y });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveConnection(c?.id ?? null, x), onDone);
      }}
    >
      {!c && (
        <div>
          <p className="mb-1.5 text-sm text-brume">Partir d&apos;un modèle</p>
          <div className="flex flex-wrap gap-1.5">
            {MODELS.map((m) => (
              <Button key={m.label} onClick={() => change(m.fill)}>
                {m.label}
              </Button>
            ))}
          </div>
        </div>
      )}
      <Field label="Nom" hint="Celui que tu diras : « Lumière du salon ».">
        <input value={x.name} onChange={(e) => change({ name: e.target.value })} required maxLength={60} className="champ" />
      </Field>
      <Field label="À quoi elle sert" hint="Delta le lit pour savoir quand l'utiliser et quelle valeur envoyer.">
        <input value={x.description} onChange={(e) => change({ description: e.target.value })} maxLength={200} placeholder="Règle la lampe du salon ; valeur : on, off ou une couleur" className="champ" />
      </Field>
      <Field label="Adresse à appeler">
        <input value={x.url} onChange={(e) => change({ url: e.target.value })} required inputMode="url" autoComplete="off" spellCheck={false} maxLength={1000} placeholder="https://" className="champ" />
      </Field>
      <Choice
        label="Méthode"
        value={x.method}
        options={[
          { value: "POST", label: "POST" },
          { value: "GET", label: "GET" },
          { value: "PUT", label: "PUT" },
        ]}
        onChange={(method) => change({ method })}
      />
      {x.method !== "GET" && (
        <Field label="Contenu envoyé" hint="{valeur} est remplacé par ce que tu demandes. Il marche aussi dans l'adresse.">
          <textarea value={x.body} onChange={(e) => change({ body: e.target.value })} rows={2} spellCheck={false} maxLength={4000} className="champ font-mono !text-[0.8125rem]" />
        </Field>
      )}
      <Field label="En-tête (facultatif)" hint="Souvent une clé d'accès : « Authorization: Bearer … ». Elle reste dans ta base et n'est jamais montrée à l'intelligence artificielle.">
        <input value={x.header} onChange={(e) => change({ header: e.target.value })} autoComplete="off" spellCheck={false} maxLength={2000} className="champ" />
      </Field>
      <Problem>{error}</Problem>
      <div className="flex flex-wrap gap-2 pt-1">
        <Button type="submit" tone="plein" busy={busy}>
          Enregistrer
        </Button>
        {c && <Remove label="Supprimer" busy={busy} onConfirm={() => run(() => deleteConnection(c.id), onDone)} />}
      </div>
    </form>
  );
}

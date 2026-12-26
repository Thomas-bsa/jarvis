"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, use, useEffect, useState } from "react";
import { clock, dayOf, hourOf, longDay, nearDay, noAnswer, toLocal } from "@/core/time";
import type { Profile, Weather } from "@/core/types";
import type { Suggestion, Today } from "@/server/today";
import { changeItem, hearBrief } from "@/server/actions/agenda";
import { takeShared, type Shared } from "@/voice/partage";
import { Dial } from "./dial";
import { engine, useEngine } from "./engine";
import { Hologram } from "./hologram";
import { Icon, SkyIcon } from "./icons";
import { Button, IconButton, useAct, useLate } from "./kit";
import { PanelCard } from "./panels";
import { Captions, Composer, Controls } from "./talk";

export interface ConsoleProps {
  profile: Profile;
  today: Today;
  weather: Promise<Weather | null>;
  /** Why the console was opened: a notification, the first meeting, or something shared by another application. */
  start: { protocol: { id: string; name: string } | null; message: Today["message"]; born: boolean; shared: boolean };
}

export function Console({ profile, today, weather, start }: ConsoleProps) {
  const awake = useEngine((s) => s.phase !== "veille");
  const panels = useEngine((s) => s.panels);
  const [writing, setWriting] = useState(false);
  const now = useNow(profile.city.tz, today.now);
  useLate(today.silent.length > 0, today);
  const crowded = panels.length > 0;

  return (
    <main className="grid h-dvh grid-cols-1 overflow-hidden lg:grid-cols-[17rem_minmax(0,1fr)_minmax(0,25rem)]">
      <DayColumn today={today} now={now} />

      <section className={`flex min-h-0 min-w-0 flex-col ${awake ? "pb-[max(1rem,env(safe-area-inset-bottom))]" : "pb-[calc(5.75rem+env(safe-area-inset-bottom))]"} lg:pb-6`}>
        <TopBar weather={weather} ready={today.ready} />

        {/* On a phone, Delta makes room for what it shows. */}
        <div className={`relative w-full [container-type:size] ${crowded ? "max-lg:-mt-10 max-lg:h-28 max-lg:shrink-0 lg:min-h-0 lg:flex-1" : "min-h-0 flex-1"}`}>
          <Heart awake={awake} small={crowded} speakLabel={profile.tone === "vous" ? "Touchez pour parler" : "Touche pour parler"}>
            <Dial data={today.dial} unread={today.silent.length > 0} now={now} className={`absolute inset-0 size-full transition-opacity duration-700 ${awake ? "opacity-45" : ""} ${crowded ? "max-lg:hidden" : ""}`} />
          </Heart>
        </div>

        {crowded && (
          <Panels
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain [mask-image:linear-gradient(transparent,black_.75rem,black_calc(100%-1.25rem),transparent)] px-4 py-3 lg:hidden"
            today={dayOf(now)}
          />
        )}

        <div className={`shrink-0 px-5 lg:pt-5 ${crowded ? "pt-1" : "pt-3"} ${crowded && !awake ? "max-lg:hidden" : ""}`}>
          {awake ? <Captions tone={profile.tone} small={crowded} /> : <Welcome today={today} start={start} />}
        </div>

        <div className="shrink-0 space-y-4 px-4 pt-4">
          {(!awake || writing) && <Composer autoFocus={awake} onSend={() => setWriting(true)} />}
          {awake && <Controls writing={writing} onWrite={() => setWriting(!writing)} />}
        </div>
      </section>

      <aside aria-label="Affichage" className="hidden min-h-0 border-l border-trait lg:block">
        {crowded ? (
          <Panels className="h-full overflow-y-auto p-5" today={dayOf(now)} />
        ) : (
          <p className="flex h-full items-center px-10 text-center text-sm text-balance text-brume/80">
            Ce que Delta te montre s&apos;affiche ici : agenda, formules, courbes, météo, articles.
          </p>
        )}
      </aside>
    </main>
  );
}

/** The time of the owner's city, moving by itself. */
function useNow(tz: string, first: string): string {
  const [now, setNow] = useState(first);
  useEffect(() => {
    const t = setInterval(() => setNow(toLocal(new Date(), tz)), 5000);
    return () => clearInterval(t);
  }, [tz]);
  return now > first ? now : first;
}

/** The hologram is the main button: it wakes Delta, or makes it stop talking. */
function Heart({ awake, small, speakLabel, children }: { awake: boolean; small: boolean; speakLabel: string; children: React.ReactNode }) {
  const speaking = useEngine((s) => s.phase === "parole");
  const label = !awake ? "Parler à Delta" : speaking ? "Interrompre Delta" : "Delta écoute";
  return (
    <div className="absolute inset-0 grid place-items-center">
      <button
        type="button"
        aria-label={label}
        data-visite="coeur"
        onPointerEnter={() => engine.prepare()}
        onPointerDown={() => engine.prepare()}
        onClick={() => (awake ? engine.hush() : void engine.wake())}
        className="group relative aspect-square w-[min(94cqw,96cqh)] max-w-[34rem] rounded-full outline-offset-[-2rem] transition-[width] duration-500 ease-doux"
      >
        {children}
        <Hologram className={`absolute inset-[13%] ${small ? "max-lg:inset-0" : ""}`} />
        {!awake && (
          <span className="absolute inset-x-0 bottom-[15%] text-center text-[0.8125rem] text-brume transition-colors group-hover:text-encre max-lg:hidden">
            {speakLabel}
          </span>
        )}
      </button>
    </div>
  );
}

function TopBar({ weather, ready }: { weather: ConsoleProps["weather"]; ready: Today["ready"] }) {
  const awake = useEngine((s) => s.phase !== "veille");
  return (
    <header className="flex h-[calc(3.25rem+env(safe-area-inset-top))] shrink-0 items-center justify-between gap-3 px-4 pt-[env(safe-area-inset-top)] lg:px-6">
      <Suspense fallback={<span />}>
        <WeatherChip weather={weather} />
      </Suspense>
      <div className="flex items-center gap-1">
        {awake ? <Telemetry /> : <Ahead ready={ready} />}
        <span data-visite="commandes" className="lg:hidden">
          <IconButton icon="chercher" label="Tout ce que tu peux demander" onClick={() => engine.palette(true)} className="-mr-2" />
        </span>
      </div>
    </header>
  );
}

/** One thing at a time that deserves a look. */
function Ahead({ ready }: { ready: Today["ready"] }) {
  const link = !ready.google
    ? { href: "/reglages#google", icon: "prise" as const, words: "Relier Google de nouveau", look: "text-ambre" }
    : !ready.news
      ? { href: "/nouveautes", icon: "nouveau" as const, words: "Nouveautés", look: "text-glace" }
      : !ready.ringing && ready.key
        ? { href: "/reglages#rappels", icon: "cloche" as const, words: "Activer les rappels", look: "text-brume" }
        : null;
  if (!link) return null;
  return (
    <Link href={link.href} className={`flex min-h-10 items-center gap-1.5 text-sm hover:text-encre ${link.look}`}>
      <Icon name={link.icon} className="size-4" />
      {link.words}
    </Link>
  );
}

function WeatherChip({ weather }: { weather: ConsoleProps["weather"] }) {
  const w = use(weather);
  if (!w) return <span />;
  return (
    <button type="button" onClick={() => engine.show({ kind: "meteo", title: w.place, weather: w })} className="flex min-h-10 items-center gap-2 text-sm text-brume hover:text-encre">
      <SkyIcon sky={w.now.sky} />
      <span className="text-encre">{w.now.temp}°</span>
      {w.place}
    </button>
  );
}

/** Real measures only: which line, how fast, for how long. */
function Telemetry() {
  const mode = useEngine((s) => s.mode);
  const model = useEngine((s) => s.model);
  const latency = useEngine((s) => s.latency);
  const since = useEngine((s) => s.since);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!since) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  const s = since && now ? Math.max(0, Math.floor((now - since) / 1000)) : 0;
  return (
    <p className="releve flex items-center gap-3 text-brume">
      {model && <span className="max-md:hidden">{model}</span>}
      {mode === "relais" && <span>relais</span>}
      {latency !== null && <span title="Entre la fin de ta phrase et la réponse">{(latency / 1000).toFixed(1).replace(".", ",")} s</span>}
      <span className="tabular-nums">
        {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
      </span>
    </p>
  );
}

function Panels({ className, today }: { className: string; today: string }) {
  const panels = useEngine((s) => s.panels);
  return (
    <div className={`space-y-4 ${className}`}>
      {panels.map((p) => (
        <PanelCard key={p.id} panel={p} today={today} />
      ))}
    </div>
  );
}

// ---------- Before the first word ----------

const FIRST_MEETING =
  "(C'est notre toute première conversation : tu viens de naître. Présente-toi en deux phrases, avec un peu d'émotion et d'esprit, puis demande-moi ce qui occupe mes journées en ce moment.)";

function Welcome({ today, start }: { today: Today; start: ConsoleProps["start"] }) {
  const router = useRouter();
  const message = start.message ?? today.message;
  const leave = () => router.replace("/", { scroll: false });

  if (!today.ready.key) return <MissingKey />;

  if (start.born) {
    return (
      <div className="text-center">
        <h1 className="font-serif text-[1.875rem] leading-tight lg:text-4xl">Delta est là.</h1>
        <p className="mx-auto mt-2 max-w-sm text-brume">Autorise le micro quand le navigateur le demande, puis parle comme à quelqu&apos;un.</p>
        <Button
          tone="plein"
          icon="micro"
          className="mt-4"
          onClick={() => {
            void engine.wake({ say: FIRST_MEETING, hidden: true });
            leave();
          }}
        >
          Faire connaissance
        </Button>
        <Button tone="nu" className="mt-4" onClick={() => engine.visit()}>
          Visite guidée
        </Button>
      </div>
    );
  }

  if (start.shared) return <SharedWelcome onLeave={leave} />;

  if (start.protocol) {
    const { name } = start.protocol;
    return (
      <div className="text-center">
        <h1 className="font-serif text-[1.875rem] leading-tight lg:text-4xl">Protocole {name}</h1>
        <p className="mt-2 text-brume">C&apos;est l&apos;heure prévue.</p>
        <div className="mt-4 flex justify-center gap-2">
          <Button
            tone="plein"
            icon="lecture"
            onClick={() => {
              void engine.wake({ say: `Lance le protocole « ${name} ».` });
              leave();
            }}
          >
            Lancer
          </Button>
          <Button tone="nu" onClick={leave}>
            Plus tard
          </Button>
        </div>
      </div>
    );
  }

  if (message) return <Message message={message} onLeave={leave} />;

  return (
    <div className="text-center">
      <h1 className="font-serif text-[1.875rem] leading-tight lg:text-4xl">{today.greeting}</h1>
      <p className="mx-auto mt-2 max-w-md text-brume">{today.ahead}</p>
      {today.silent.length > 0 && <p className="mx-auto mt-1 max-w-md text-sm text-brume lg:hidden">{noAnswer(today.silent)}.</p>}
      <Suggestions list={today.suggestions} />
    </div>
  );
}

function Suggestions({ list }: { list: Suggestion[] }) {
  return (
    <ul className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] sm:justify-center-safe">
      {list.map((s) => (
        <li key={s.resume ?? s.label} className="shrink-0">
          <button type="button" onClick={() => !(s.resume === undefined && engine.order(s.say)) && void engine.wake({ say: s.say, resume: s.resume, hidden: Boolean(s.resume) })} className="min-h-9 rounded-full border border-trait px-3.5 text-sm text-brume transition-colors hover:border-trait-fort hover:text-encre">
            {s.label}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Something came from another application. A tap is needed anyway, for the sound. */
function SharedWelcome({ onLeave }: { onLeave: () => void }) {
  const [shared, setShared] = useState<Shared | null | "waiting">("waiting");
  useEffect(() => {
    let mine = true;
    void takeShared().then((s) => mine && setShared(s));
    return () => {
      mine = false;
    };
  }, []);
  if (shared === "waiting") return <p className="text-center text-brume">Un instant.</p>;
  const what = shared && (shared.files.length > 1 ? `${shared.files.length} fichiers` : (shared.files[0]?.name ?? (shared.title || shared.url || shared.text.slice(0, 120))));
  return (
    <div className="mx-auto max-w-xl text-center">
      <h1 className="font-serif text-[1.875rem] leading-tight lg:text-4xl">{what ? "Tu m'as partagé" : "Rien n'est arrivé"}</h1>
      <p className="mx-auto mt-2 line-clamp-3 max-w-md break-words text-brume">{what || "Le partage n'a pas abouti. Recommence depuis l'autre application."}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {shared && what && (
          <Button
            tone="plein"
            icon="oeil"
            onClick={() => {
              void engine.takeShared(shared);
              onLeave();
            }}
          >
            Regarder avec Delta
          </Button>
        )}
        <Button tone="nu" onClick={onLeave}>
          Fermer
        </Button>
      </div>
    </div>
  );
}

/** What a protocol prepared while nobody was there. */
function Message({ message, onLeave }: { message: NonNullable<Today["message"]>; onLeave: () => void }) {
  const [reading, setReading] = useState(false);
  const { run, error } = useAct();
  const seen = () => run(() => hearBrief(message.id), onLeave);
  return (
    <div className="mx-auto max-w-xl text-center">
      <h1 className="text-sm text-ambre">Message de Delta : {message.title}</h1>
      <p className="mx-auto mt-2 max-h-[22dvh] overflow-y-auto font-serif text-lg leading-snug">{message.text}</p>
      {error && <p className="mt-2 text-sm text-braise">{error}</p>}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button
          tone="plein"
          icon="lecture"
          busy={reading}
          onClick={() => {
            setReading(true);
            engine
              .read(message.text)
              .catch((e: Error) => engine.tell(e.message, "souci"))
              .finally(() => setReading(false));
          }}
        >
          Écouter
        </Button>
        <Button
          icon="micro"
          onClick={() => {
            void engine.wake({ say: `(Je viens de lire le message que tu m'avais laissé, « ${message.title} » : ${message.text} Enchaîne en une phrase, sans le répéter.)`, hidden: true });
            seen();
          }}
        >
          Répondre
        </Button>
        <Button tone="nu" onClick={seen}>
          C&apos;est lu
        </Button>
      </div>
    </div>
  );
}

function MissingKey() {
  return (
    <div className="mx-auto max-w-lg text-center">
      <h1 className="font-serif text-[1.625rem] leading-tight">Il manque la clé de la voix</h1>
      <p className="mt-2 text-[0.9375rem] text-brume">
        Crée une clé gratuite sur{" "}
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-glace underline underline-offset-3">
          Google AI Studio
        </a>
        , puis ajoute-la dans Vercel (Settings, Environment Variables) sous le nom <code className="releve text-encre">GEMINI_API_KEY</code>, et redéploie.
      </p>
    </div>
  );
}

// ---------- The day, on a wide screen ----------

function DayColumn({ today, now }: { today: Today; now: string }) {
  const day = dayOf(now);
  const { run } = useAct();
  const empty = !today.events.length && !today.reminders.length;
  return (
    <aside aria-label="Aujourd'hui" className="hidden min-h-0 flex-col gap-7 overflow-y-auto border-r border-trait px-5 py-6 lg:flex">
      <section>
        <h2 className="font-serif text-xl first-letter:uppercase">{longDay(day)}</h2>
        {empty && !today.silent.length && <p className="mt-3 text-sm text-brume">Rien de prévu aujourd&apos;hui.</p>}
        <ul className="mt-3 space-y-2.5">
          {today.events.map((o, i) => (
            <li key={i} className={`grid grid-cols-[3.75rem_1fr] items-baseline gap-2 text-[0.9375rem] leading-snug ${!o.allDay && (o.end ?? o.start) < now ? "opacity-45" : ""}`}>
              <span className="releve text-brume">{o.allDay ? "journée" : clock(hourOf(o.start))}</span>
              <span>
                {o.title}
                {o.place && <span className="block text-[0.8125rem] text-brume">{o.place}</span>}
              </span>
            </li>
          ))}
          {today.reminders.map((r) => (
            <li key={r.id + r.at} className="grid grid-cols-[3.75rem_1fr] items-baseline gap-2 text-[0.9375rem] leading-snug">
              <span className="releve text-brume">{clock(hourOf(r.at))}</span>
              <span className="flex items-baseline gap-1.5">
                <Icon name="cloche" className="size-3.5 translate-y-0.5 text-brume" />
                {r.text}
              </span>
            </li>
          ))}
        </ul>
        {today.silent.length > 0 && <p className="mt-3 text-sm text-brume">{noAnswer(today.silent)}.</p>}
      </section>
      {today.todo.length > 0 && (
        <section>
          <h2 className="text-sm text-brume">À faire</h2>
          <ul className="mt-2">
            {today.todo.slice(0, 8).map((i) => (
              <li key={i.id}>
                <label className="flex items-start gap-2.5 py-1.5 text-[0.9375rem] leading-snug">
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0" onChange={(e) => run(() => changeItem(i.id, { done: e.target.checked }))} />
                  <span>
                    {i.text}
                    {i.due && <span className={`block text-[0.8125rem] ${i.due < day ? "text-braise" : "text-brume"}`}>{i.due < day ? `en retard, ${nearDay(i.due, day)}` : nearDay(i.due, day)}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}
      {today.health && (
        <section>
          <h2 className="text-sm text-brume">Santé</h2>
          <Link href="/sante" className="mt-1.5 block text-[0.9375rem] leading-relaxed hover:text-glace">
            {today.health.split(" · ").map((x) => (
              <span key={x} className="block first-letter:uppercase">
                {x}
              </span>
            ))}
          </Link>
        </section>
      )}
      <Link href="/journee" className="mt-auto flex items-center gap-1 text-sm text-brume hover:text-encre">
        Toute la journée <Icon name="droite" className="size-4" />
      </Link>
    </aside>
  );
}

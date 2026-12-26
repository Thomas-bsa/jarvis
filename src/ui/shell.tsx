"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Profile } from "@/core/types";
import type { Phrase, Timer } from "@/voice/engine";
import { EngineHost, engine, useEngine } from "./engine";
import { Hologram } from "./hologram";
import { Delta, Icon, type IconName } from "./icons";
import { IconButton } from "./kit";
import { Palette } from "./palette";
import { DropZone } from "./papers";
import "./settings/device"; // catches the browser's offer to install the application
import { StateLine } from "./talk";
import { Floating } from "./floating";
import { Tint } from "./tint";
import { Tour } from "./tour";
import { Vision } from "./vision";

// What surrounds every page: the way around, and everything that must stay in sight
// wherever you are (a conversation, a timer, what the camera sees).

interface Place {
  href: string;
  label: string;
  icon: IconName;
}
const HEALTH: Place = { href: "/sante", label: "Santé", icon: "sante" };
const PLACES: Place[] = [
  { href: "/journee", label: "Journée", icon: "journee" },
  { href: "/memoire", label: "Mémoire", icon: "memoire" },
  { href: "/protocoles", label: "Protocoles", icon: "protocoles" },
  { href: "/reglages", label: "Réglages", icon: "reglages" },
];

export interface ShellProps {
  profile: Profile;
  /** Is Google Health linked? */
  health: boolean;
  /** What the owner says to start a protocol. */
  phrases: Phrase[];
  /** Every protocol, by name. */
  protocols: string[];
  children: React.ReactNode;
}

export function Shell({ profile, health, phrases, protocols, children }: ShellProps) {
  const path = usePathname();
  const awake = useEngine((s) => s.phase !== "veille");
  const vision = useEngine((s) => s.vision);
  const home = path === "/";
  return (
    <>
      <Tint colour={profile.look.colour} />
      <EngineHost profile={profile} phrases={phrases} />
      {/* Behind the camera, nothing can be touched. */}
      <div className="lg:pl-20" inert={vision}>
        <Rail path={path} places={health ? [PLACES[0], HEALTH, ...PLACES.slice(1)] : PLACES} />
        {children}
        {!vision && <Eye home={home} />}
        {!home && <Capsule tone={profile.tone} awake={awake} />}
        {!(home && awake) && <Dock path={path} />}
      </div>
      <Vision profile={profile} />
      <Floating profile={profile} />
      <Running />
      <Notice />
      <DropZone />
      <Palette health={health} protocols={protocols} />
      <Tour />
    </>
  );
}

const here = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

function Rail({ path, places }: { path: string; places: Place[] }) {
  return (
    <nav aria-label="Navigation" className="fixed inset-y-0 left-0 z-20 hidden w-20 flex-col items-center border-r border-trait py-5 lg:flex">
      <Link href="/" aria-label="Console" aria-current={path === "/" ? "page" : undefined} className="grid size-12 place-items-center text-brume transition-colors hover:text-encre aria-[current]:text-glace">
        <Delta className="size-7" />
      </Link>
      <ul className="my-auto space-y-2">
        {places.map((p) => (
          <li key={p.href}>
            <Link
              href={p.href}
              data-visite={p.href}
              aria-current={here(path, p.href) ? "page" : undefined}
              className="flex w-18 flex-col items-center gap-1.5 rounded-xl py-2.5 text-[0.75rem] text-brume transition-colors hover:text-encre aria-[current]:text-glace"
            >
              <Icon name={p.icon} className="size-6" />
              {p.label}
            </Link>
          </li>
        ))}
      </ul>
      <button
        type="button"
        data-visite="commandes"
        title="Tout ce que tu peux demander (Ctrl K)"
        onClick={() => engine.palette(true)}
        className="flex w-18 flex-col items-center gap-1.5 rounded-xl py-2.5 text-[0.75rem] text-brume transition-colors hover:text-encre"
      >
        <Icon name="chercher" className="size-6" />
        Demandes
      </button>
    </nav>
  );
}

function Dock({ path }: { path: string }) {
  const link = (p: Place) => (
    <Link
      key={p.href}
      href={p.href}
      data-visite={p.href}
      aria-current={here(path, p.href) ? "page" : undefined}
      className="flex flex-1 flex-col items-center gap-1 pt-2.5 pb-1.5 text-[0.6875rem] text-brume aria-[current]:text-glace"
    >
      <Icon name={p.icon} className="size-6" />
      {p.label}
    </Link>
  );
  return (
    <nav aria-label="Navigation" className="fixed inset-x-0 bottom-0 z-20 border-t border-trait bg-nuit pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div className="mx-auto flex max-w-lg items-stretch px-1">
        {PLACES.slice(0, 2).map(link)}
        <div className="flex w-20 justify-center">
          <button
            type="button"
            aria-label="Parler à Delta"
            onPointerDown={() => engine.prepare()}
            onClick={() => engine.toggle()}
            className="-mt-5 grid size-16 place-items-center rounded-full border border-glace/50 bg-nuit-2 text-glace shadow-[0_0_32px_-6px_color-mix(in_oklab,var(--color-glace)_45%,transparent)] active:scale-95"
          >
            <Delta className="size-7 -translate-y-0.5" />
          </button>
        </div>
        {PLACES.slice(2).map(link)}
      </div>
    </nav>
  );
}

/** The conversation, folded, on the other pages. */
function Capsule({ tone, awake }: { tone: Profile["tone"]; awake: boolean }) {
  const last = useEngine((s) => s.lines[s.lines.length - 1]);
  const muted = useEngine((s) => s.muted);
  if (!awake) {
    return (
      <button
        type="button"
        onPointerEnter={() => engine.prepare()}
        onClick={() => void engine.wake()}
        className="fixed right-6 bottom-6 z-20 hidden h-12 items-center gap-2.5 rounded-full border border-glace/45 bg-nuit-2 pr-5 pl-4 text-glace transition-colors hover:border-glace lg:flex"
      >
        <Delta className="size-5" />
        Parler à Delta
      </button>
    );
  }
  return (
    <aside
      aria-label="Conversation avec Delta"
      className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md animate-monter items-center gap-1 rounded-2xl border border-trait-fort bg-nuit-2/95 py-2 pr-2 pl-1 backdrop-blur-xl lg:right-6 lg:bottom-6 lg:left-auto lg:w-[26rem]"
    >
      <Link href="/" aria-label="Revenir à la console" className="flex min-w-0 flex-1 items-center gap-2">
        <Hologram className="relative size-14 shrink-0" points={1100} />
        <span className="min-w-0">
          <StateLine tone={tone} />
          {last && <span className={`line-clamp-2 font-serif text-[0.9375rem] leading-snug ${last.who === "moi" ? "text-glace italic" : ""}`}>{last.text.slice(-140)}</span>}
        </span>
      </Link>
      <IconButton icon={muted ? "micro-coupe" : "micro"} label={muted ? "Rouvrir le micro" : "Couper le micro"} aria-pressed={!muted} onClick={() => engine.mute()} className={muted ? "" : "text-glace"} />
      <IconButton icon="fermer" label="Terminer la conversation" onClick={() => engine.sleep()} />
    </aside>
  );
}

/** What Delta sees is always shown to you. */
function Eye({ home }: { home: boolean }) {
  const sight = useEngine((s) => s.sight);
  const facing = useEngine((s) => s.facing);
  const floating = useEngine((s) => s.floating);
  const video = useRef<HTMLVideoElement>(null);
  const [large, setLarge] = useState(false);
  useEffect(() => {
    if (!floating) engine.eyes.attach(sight ? video.current : null);
  }, [sight, facing, floating]);
  if (!sight) return null;
  return (
    <figure
      className={
        large
          ? "fixed inset-0 z-30 bg-nuit/95 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
          : `cadre fixed top-[calc(3.75rem+env(safe-area-inset-top))] right-4 z-30 w-32 p-1 lg:w-56 ${home ? "lg:top-16 lg:left-[23.5rem]" : "lg:top-auto lg:right-6 lg:bottom-28"}`
      }
    >
      <button type="button" onClick={() => (sight === "camera" ? void engine.vision(true) : setLarge(!large))} aria-label={large ? "Réduire l'image" : "Agrandir l'image"} className="block size-full">
        <video ref={video} autoPlay muted playsInline className={`size-full ${large ? "object-contain" : "max-h-44 object-cover"} ${sight === "camera" && facing === "user" ? "-scale-x-100" : ""}`} />
      </button>
      <figcaption className={`flex justify-end gap-1 ${large ? "absolute right-4 bottom-[calc(1.5rem+env(safe-area-inset-bottom))]" : "absolute right-1 bottom-1"}`}>
        {sight === "camera" && <IconButton icon="retourner" label="Changer de caméra" onClick={() => engine.flip()} className="!size-9 bg-nuit/70 text-encre" />}
        <IconButton icon="fermer" label={sight === "camera" ? "Fermer la caméra" : "Ne plus montrer l'écran"} onClick={() => engine.closeEyes()} className="!size-9 bg-nuit/70 text-encre" />
      </figcaption>
    </figure>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
function left(t: Timer, now: number): string {
  const s = Math.max(0, Math.ceil((t.end - now) / 1000));
  const h = Math.floor(s / 3600);
  return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

/** What goes on by itself: timers, and long searches. */
function Running() {
  const timers = useEngine((s) => s.timers);
  const works = useEngine((s) => s.works);
  const [now, setNow] = useState(0);
  const any = timers.length > 0;
  useEffect(() => {
    if (!any) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 250);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [any]);
  if (!(any && now) && !works.length) return null;
  return (
    <ul className="pointer-events-none fixed inset-x-0 top-[calc(.625rem+env(safe-area-inset-top))] z-30 flex flex-col items-center gap-1.5 lg:pl-20">
      {works.map((w) => (
        <li key={w.id} role="status" className="pointer-events-auto flex h-10 max-w-[calc(100vw-1.5rem)] animate-monter items-center gap-2 rounded-full border border-trait-fort bg-nuit-2/95 pr-1 pl-3 text-sm">
          <Icon name="chercher" className="size-4 shrink-0 animate-pouls text-glace" />
          <span className="max-w-48 truncate">{w.title}</span>
          {w.step && <span className="shrink-0 text-brume">{w.step}</span>}
          <IconButton icon="fermer" label={`Ne plus suivre la recherche ${w.title}`} onClick={() => engine.dropWork(w.id)} className="!size-8" />
        </li>
      ))}
      {timers.map((t) => {
        if (!now) return null;
        const share = t.over ? 1 : 1 - Math.max(0, t.end - now) / (t.total * 1000);
        return (
          <li key={t.id} className={`pointer-events-auto flex h-10 animate-monter items-center gap-2 rounded-full border bg-nuit-2/95 pr-1 pl-3 text-sm ${t.over ? "border-ambre text-ambre" : "border-trait-fort"}`}>
            <svg viewBox="0 0 20 20" className="size-4 -rotate-90" fill="none" strokeWidth="2.5" aria-hidden>
              <circle cx="10" cy="10" r="8" stroke="currentColor" strokeOpacity=".2" />
              <circle cx="10" cy="10" r="8" stroke="currentColor" pathLength="1" strokeDasharray={`${share} 1`} />
            </svg>
            <span className="max-w-40 truncate">{t.name}</span>
            <span className="font-medium tabular-nums">{t.over ? "terminé" : left(t, now)}</span>
            <IconButton icon="fermer" label={`${t.over ? "Fermer" : "Arrêter"} le minuteur ${t.name}`} onClick={() => engine.stopTimer(t.id)} className="!size-8" />
          </li>
        );
      })}
    </ul>
  );
}

function Notice() {
  const notice = useEngine((s) => s.notice);
  useEffect(() => {
    if (notice?.tone !== "info") return;
    const t = setTimeout(() => engine.tell(null), 9000);
    return () => clearTimeout(t);
  }, [notice]);
  if (!notice) return null;
  return (
    <div role="status" className="fixed inset-x-3 top-[calc(3.5rem+env(safe-area-inset-top))] z-40 mx-auto flex max-w-md animate-monter items-start gap-2 rounded-xl border border-trait-fort bg-nuit-3 py-2 pr-1 pl-4 text-[0.9375rem] leading-snug lg:top-6 lg:max-w-sm">
      <p className={`flex-1 py-1.5 ${notice.tone === "souci" ? "text-braise" : ""}`}>{notice.text}</p>
      <IconButton icon="fermer" label="Fermer" onClick={() => engine.tell(null)} className="!size-9" />
    </div>
  );
}

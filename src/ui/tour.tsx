"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isPhone } from "@/voice/appareil";
import { engine, useEngine } from "./engine";
import { Button } from "./kit";

interface Step {
  /** The `data-visite` of what is shown. */
  at: string;
  title: string;
  text: string;
  /** Said differently where there is a keyboard. */
  desk?: string;
}

const STEPS: Step[] = [
  {
    at: "coeur",
    title: "Touche, et parle",
    text: "Delta t'écoute et te répond à voix haute. Coupe-lui la parole quand tu veux : une autre touche, ou simplement ta voix.",
    desk: "Delta t'écoute et te répond à voix haute. Coupe-lui la parole quand tu veux : un clic, la barre d'espace, ou simplement ta voix.",
  },
  { at: "ecrire", title: "Ou écris", text: "Au lieu de parler, écris. Le trombone prend une photo, un PDF, un document Word ou Excel. L'appareil photo ouvre le mode Vision : Delta voit ce que tu lui montres." },
  {
    at: "commandes",
    title: "Tout ce que tu peux demander",
    text: "La liste complète est ici, avec une recherche. Dire « Aide » l'ouvre aussi.",
    desk: "La liste complète est ici, avec une recherche. Ctrl K (⌘ K sur un Mac) l'ouvre de partout, et dire « Aide » aussi.",
  },
  { at: "/journee", title: "Ta journée", text: "Agenda, rappels, listes : tout s'y corrige à la main. Relié à Google Agenda, il reste à jour des deux côtés." },
  { at: "/memoire", title: "Sa mémoire", text: "Ce que Delta sait de toi, vos conversations, tes notes et tes documents. Tu peux tout relire, corriger, effacer." },
  { at: "/protocoles", title: "Ses habitudes", text: "Un protocole enchaîne plusieurs choses : le point du matin à 7 h 15, ou « Je rentre » quand tu le dis. Les veilles et les raccourcis sont là aussi." },
  { at: "/reglages", title: "À ton goût", text: "La voix, le caractère, l'apparence, et ce que Delta peut relier : Google, Telegram, ta propre voix, une IA de secours." },
];

/** Seven stops, shown on the real thing. */
export function Tour() {
  const on = useEngine((s) => s.tour);
  return on ? <Guide /> : null;
}

interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where that thing is right now: the page may still be arriving, or be resized. */
function usePlace(name: string): Place | null {
  const [place, setPlace] = useState<Place | null>(null);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      const seen = [...document.querySelectorAll(`[data-visite="${name}"]`)].map((e) => e.getBoundingClientRect()).find((r) => r.width > 0 && r.height > 0);
      setPlace((old) => {
        if (!seen) return null;
        return old && old.x === seen.x && old.y === seen.y && old.w === seen.width && old.h === seen.height ? old : { x: seen.x, y: seen.y, w: seen.width, h: seen.height };
      });
      frame = requestAnimationFrame(measure);
    };
    frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [name]);
  return place;
}

const CARD = 344;
const ROOM = 230;
const GAP = 16;

/** Beside it, below it, above it, or at the bottom of the screen. */
function beside(p: Place | null): React.CSSProperties {
  const [vw, vh] = [window.innerWidth, window.innerHeight];
  const width = Math.min(CARD, vw - 2 * GAP);
  const keep = (v: number, max: number) => Math.max(GAP, Math.min(v, max - GAP));
  const middle = (vw - width) / 2;
  if (!p) return { width, left: middle, top: vh / 2 - ROOM / 2 };
  const left = keep(p.x + p.w / 2 - width / 2, vw - width);
  if (p.w < vw / 3 && p.x + p.w + GAP + width < vw - GAP) return { width, left: p.x + p.w + GAP, top: keep(p.y + p.h / 2 - ROOM / 2, vh - ROOM) };
  if (p.y + p.h + GAP + ROOM < vh) return { width, left, top: p.y + p.h + GAP };
  if (p.y - GAP - ROOM > 0) return { width, left, bottom: vh - p.y + GAP };
  return { width, left: middle, bottom: GAP };
}

function Guide() {
  const router = useRouter();
  const path = usePathname();
  const box = useRef<HTMLDialogElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [n, setN] = useState(0);
  const step = STEPS[n];
  const place = usePlace(step.at);
  const last = n === STEPS.length - 1;

  useEffect(() => {
    if (path !== "/") router.push("/");
  }, [path, router]);
  useEffect(() => {
    const d = box.current!;
    d.showModal();
    next.current?.focus();
    const closed = () => engine.visit(false);
    d.addEventListener("close", closed);
    return () => d.removeEventListener("close", closed);
  }, []);

  const go = (to: number) => setN(Math.max(0, Math.min(to, STEPS.length - 1)));
  return (
    <dialog
      ref={box}
      aria-label="Visite guidée"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(n + 1);
        else if (e.key === "ArrowLeft") go(n - 1);
      }}
      className="m-0 size-full max-h-none max-w-none overflow-hidden bg-transparent backdrop:bg-transparent"
    >
      <div
        aria-hidden
        className={`absolute rounded-2xl shadow-[0_0_0_200vmax_rgb(5_7_11/.8)] transition-all duration-500 ease-doux ${place ? "ring-1 ring-glace/70" : ""}`}
        style={place ? { left: place.x - 4, top: place.y - 4, width: place.w + 8, height: place.h + 8 } : { left: "50%", top: "50%", width: 0, height: 0 }}
      />
      <section key={n} aria-live="polite" className="absolute animate-monter rounded-2xl border border-trait-fort bg-nuit-2 p-5" style={beside(place)}>
        <h2 className="font-serif text-xl">{step.title}</h2>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-brume">{(!isPhone() && step.desk) || step.text}</p>
        <div className="mt-4 flex items-center justify-between gap-2">
          <span className="text-sm text-brume tabular-nums">
            {n + 1} sur {STEPS.length}
          </span>
          <span className="flex items-center gap-1">
            {n > 0 ? (
              <Button tone="nu" onClick={() => go(n - 1)}>
                Retour
              </Button>
            ) : (
              <Button tone="nu" onClick={() => box.current?.close()}>
                Passer
              </Button>
            )}
            <Button ref={next} tone="plein" autoFocus onClick={() => (last ? box.current?.close() : go(n + 1))}>
              {last ? "Terminer" : "Suite"}
            </Button>
          </span>
        </div>
      </section>
    </dialog>
  );
}

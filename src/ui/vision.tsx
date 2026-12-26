"use client";

import { useEffect, useRef, useState } from "react";
import { THINGS, type Sign, Hold } from "@/core/signs";
import { dayOf, now as nowIn } from "@/core/time";
import type { Profile } from "@/core/types";
import { canFloat, isPhone } from "@/voice/appareil";
import { Watcher, watcherIsKept } from "@/voice/gestes";
import { engine, useEngine } from "./engine";
import { Icon, type IconName } from "./icons";
import { IconButton } from "./kit";
import { PanelCard } from "./panels";
import { Captions, Composer } from "./talk";

// The camera fills the screen, and Delta looks along. One tap asks about this very moment.

interface Ask {
  label: string;
  words: string;
  /** Needs the camera that looks at the owner, and time to step back. */
  back?: boolean;
}

const LOOK: Ask = { label: "C'est quoi ?", words: "Qu'est-ce que c'est ? Dis-le en une phrase, puis ce qu'il est utile d'en savoir." };
const ASKS: Ask[] = [
  LOOK,
  { label: "Traduis", words: "Traduis en français le texte que tu vois ; s'il est déjà en français, traduis-le en anglais. S'il est long, affiche la traduction au tableau et dis-en l'essentiel." },
  { label: "Lis-moi ça", words: "Lis-moi à voix haute le texte que tu vois, sans rien y changer. S'il est très long, donne d'abord l'essentiel et demande si je veux tout." },
  { label: "Calories", words: "Estime les calories de ce que je te montre, aliment par aliment avec la quantité que tu supposes, puis le total. Affiche le détail au tableau ; à voix haute, dis le total et ce dont tu n'es pas sûr." },
  { label: "Que cuisiner ?", words: "Voici ce que j'ai sous la main. Propose un seul plat simple avec, dis ce qui manque, et demande si je veux la recette." },
  { label: "C'est cuit ?", words: "Est-ce assez cuit ? Réponds d'abord par oui ou non, dis à quoi tu le vois, et combien de temps encore si besoin. Pour la viande et le poisson, dis comment vérifier sans se fier à la seule image." },
  { label: "Le moins cher", words: "Identifie précisément ce produit : marque, modèle, référence. Puis cherche sur le web où il est le moins cher, et donne deux ou trois prix avec leurs sources. Si tu hésites sur le modèle, dis-le avant de chercher." },
  { label: "Ma plante", words: "Quelle est cette plante, et comment va-t-elle ? Dis ce qui ne va pas si tu le vois, et la chose la plus utile à faire cette semaine." },
  { label: "Répare avec moi", words: "Quelque chose ne marche pas là-dessus. Dis ce que tu vois d'anormal, puis guide-moi une étape à la fois, en attendant que je te montre le résultat." },
  { label: "Explique l'exercice", words: "Aide-moi à comprendre cet exercice : affiche la démarche au tableau, et dis le raisonnement en bref." },
  { label: "Ma posture", words: "Regarde comment je me tiens. Dis ce qui va, puis la première chose à corriger, simplement.", back: true },
  { label: "Ma tenue", words: "Que penses-tu de ma tenue ? Sois franc et bienveillant : ce qui marche, et un seul changement qui l'améliorerait.", back: true },
];

const SIGN_WORDS: Record<Sign, string> = { paume: "Stop", index: "Regarde", victoire: "Photo" };
const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));

export function Vision({ profile }: { profile: Profile }) {
  const on = useEngine((s) => s.vision);
  return on ? <Viewfinder profile={profile} /> : null;
}

function Viewfinder({ profile }: { profile: Profile }) {
  const sight = useEngine((s) => s.sight);
  const facing = useEngine((s) => s.facing);
  const torch = useEngine((s) => s.torch);
  const muted = useEngine((s) => s.muted);
  const floating = useEngine((s) => s.floating);
  const panels = useEngine((s) => s.panels);
  const [phone] = useState(isPhone);
  const [floats] = useState(canFloat);
  const [writing, setWriting] = useState(false);
  const [count, setCount] = useState(0);
  const [before] = useState(() => new Set(engine.store.get().panels.map((p) => p.id)));
  const video = useRef<HTMLVideoElement>(null);
  const inset = useRef<HTMLVideoElement>(null);
  const marks = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (sight && !floating) engine.eyes.attach(video.current, inset.current);
  }, [sight, facing, floating]);

  const ask = async (a: Ask) => {
    if (a.back) {
      if (engine.store.get().facing !== "user") await engine.see("camera", "user");
      for (let s = 4; s > 0; s--) {
        setCount(s);
        await wait(1000);
      }
      setCount(0);
    }
    if (engine.store.get().vision) engine.ask(a.words, a.label);
  };
  const photo = () => engine.effect({ do: "photo" }, true);
  const watch = useWatch(video, marks, (sign) => {
    if (sign === "paume") engine.hush();
    else if (sign === "index") void ask(LOOK);
    else photo();
  });

  const panel = panels.find((p) => !before.has(p.id));

  return (
    <section aria-label="Vision" className="fixed inset-0 z-30 overflow-hidden bg-black">
      <video ref={video} autoPlay muted playsInline className={`absolute inset-0 size-full object-cover ${facing === "user" ? "-scale-x-100" : ""}`} />
      <canvas ref={marks} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
      <div aria-hidden style={{ "--coin": "rgb(255 255 255 / .6)", "--fond": "transparent" } as React.CSSProperties} className="cadre pointer-events-none absolute inset-x-[7%] top-[14%] bottom-[42%] lg:inset-x-[18%] lg:top-[12%] lg:bottom-[34%]" />
      <video ref={inset} autoPlay muted playsInline className={`absolute top-[calc(4.25rem+env(safe-area-inset-top))] right-4 aspect-[3/4] w-28 -scale-x-100 rounded-xl border border-white/25 object-cover ${facing === "both" ? "" : "hidden"}`} />
      {count > 0 && (
        <p role="status" className="absolute inset-x-0 top-[30%] text-center">
          <span className="block font-serif text-8xl">{count}</span>
          <span className="mt-2 block">Recule un peu, je te regarde.</span>
        </p>
      )}

      <header className="absolute inset-x-0 top-0 flex items-center gap-1 bg-linear-to-b from-nuit/85 to-transparent px-2 pt-[max(.5rem,env(safe-area-inset-top))] pb-6">
        <Tool icon="fermer" label="Fermer la caméra" onClick={() => void engine.vision(false)} />
        <Tool icon="reduire" label="Réduire l'image" onClick={() => engine.shrink()} />
        <span className="flex-1" />
        {phone && <Tool icon="torche" label={torch ? "Éteindre la lampe" : "Allumer la lampe"} on={torch} onClick={() => void engine.shine(!torch)} />}
        {phone && <Tool icon="visage" label={facing === "both" ? "Une seule caméra" : "Les deux caméras à la fois"} on={facing === "both"} onClick={() => void engine.vision(true, facing === "both" ? "environment" : "both")} />}
        <Tool icon="main" label={watch.on ? "Ne plus suivre mes gestes" : "Suivre mes gestes"} on={watch.on} busy={watch.share !== null} onClick={watch.toggle} />
        {floats && <Tool icon="fenetre" label="Garder au-dessus des autres fenêtres" on={Boolean(floating)} onClick={() => engine.effect({ do: "fenetre", on: !floating }, true)} />}
      </header>

      {watch.note && (
        <p role="status" className="absolute inset-x-4 top-[calc(3.75rem+env(safe-area-inset-top))] mx-auto max-w-sm rounded-xl bg-nuit/85 px-4 py-2.5 text-center text-[0.9375rem]">
          {watch.note}
          {watch.share !== null && (
            <span className="mt-2 block h-0.5 overflow-hidden rounded-full bg-trait-fort">
              <span className="block h-full bg-glace transition-[width]" style={{ width: `${Math.round(watch.share * 100)}%` }} />
            </span>
          )}
        </p>
      )}

      {panel && (
        <div className="absolute inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] max-h-[42dvh] overflow-y-auto overscroll-contain lg:right-5 lg:left-auto lg:max-h-[70dvh] lg:w-96">
          <PanelCard panel={panel} today={dayOf(nowIn(profile.city.tz))} />
        </div>
      )}

      {/* Small text over a bright picture needs a lighter grey and a darker ground. */}
      <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-nuit via-nuit/80 via-65% to-transparent pt-24 pb-[max(1rem,env(safe-area-inset-bottom))] [--color-brume:#cfdae5] [text-shadow:0_1px_6px_rgb(5_7_11/.9)]">
        <div className="px-5">
          <Captions tone={profile.tone} small />
        </div>
        <ul className="mt-2 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] lg:justify-center-safe">
          {ASKS.map((a) => (
            <li key={a.label} className="shrink-0">
              <button type="button" disabled={count > 0} onClick={() => void ask(a)} className="min-h-10 rounded-full border border-trait-fort bg-nuit/70 px-3.5 text-sm transition-colors hover:border-glace hover:text-glace disabled:opacity-50">
                {a.label}
              </button>
            </li>
          ))}
        </ul>
        {writing && (
          <div className="mt-3 px-4">
            <Composer autoFocus />
          </div>
        )}
        <div className="mt-4 flex items-center justify-center gap-3" role="group" aria-label="Commandes de la vision">
          <Tool large icon="photo" label="Garder une photo" onClick={photo} />
          <Tool large icon="clavier" label={writing ? "Fermer le clavier" : "Écrire"} on={writing} onClick={() => setWriting(!writing)} />
          <button
            type="button"
            aria-label="Regarde"
            title="Regarde"
            disabled={count > 0}
            onClick={() => void ask(LOOK)}
            className="grid size-18 place-items-center rounded-full border-2 border-glace bg-glace/15 text-glace transition-transform active:scale-95 disabled:opacity-50"
          >
            <Icon name="oeil" className="size-8" />
          </button>
          <Tool large icon={muted ? "micro-coupe" : "micro"} label={muted ? "Rouvrir le micro (M)" : "Couper le micro (M)"} on={!muted} onClick={() => engine.mute()} />
          {phone ? (
            <Tool large icon="retourner" label="Changer de caméra" onClick={() => engine.flip()} />
          ) : (
            <Tool large icon="fermer" label="Terminer la conversation" onClick={() => engine.sleep()} />
          )}
        </div>
      </div>
    </section>
  );
}

function Tool({ icon, label, on = false, busy = false, large = false, onClick }: { icon: IconName; label: string; on?: boolean; busy?: boolean; large?: boolean; onClick: () => void }) {
  return (
    <IconButton
      icon={icon}
      label={label}
      aria-pressed={on}
      onClick={onClick}
      className={`!rounded-full ${large ? "!size-13 border bg-nuit/60" : "!size-11"} ${on ? "border-glace text-glace" : "border-trait-fort text-encre"} ${busy ? "animate-pouls" : ""}`}
    />
  );
}

const WATCH_KEY = "delta-gestes";
const TIPS = [4, 8, 12, 16, 20];
const HOW = "Paume ouverte : je me tais. Index levé : je regarde. V de la victoire : une photo.";

/** Hands and things, recognised on the device and drawn over the picture. */
function useWatch(video: React.RefObject<HTMLVideoElement | null>, canvas: React.RefObject<HTMLCanvasElement | null>, onSign: (s: Sign) => void) {
  const [on, setOn] = useState(false);
  const [share, setShare] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const act = useRef(onSign);
  useEffect(() => {
    act.current = onSign;
  });

  // Asked for once, and already downloaded: it starts with the camera.
  useEffect(() => {
    if (localStorage.getItem(WATCH_KEY) !== "1") return;
    let mine = true;
    void watcherIsKept().then((kept) => mine && kept && setOn(true));
    return () => {
      mine = false;
    };
  }, []);

  useEffect(() => {
    if (!on) return;
    const c = canvas.current;
    const watcher = new Watcher();
    let frame = 0;
    let fade: ReturnType<typeof setTimeout> | null = null;
    const say = (words: string, ms: number) => {
      setNote(words);
      if (fade) clearTimeout(fade);
      fade = setTimeout(() => setNote(null), ms);
    };
    const begin = async () => {
      const first = !(await watcherIsKept());
      setShare(0);
      setNote(first ? "Je télécharge de quoi suivre tes mains : environ 16 Mo, une seule fois." : "Je prépare le suivi des gestes.");
      try {
        await watcher.start(() => video.current, (s) => setShare(s));
        say(HOW, 7000);
        frame = requestAnimationFrame(draw);
      } catch (e) {
        console.warn("gestures", e);
        say(`Les gestes ne marchent pas sur cet appareil. ${(e as Error).message}`, 7000);
        setOn(false);
      } finally {
        setShare(null);
      }
    };

    const hold = new Hold();
    const smooth = new Map<string, number[]>();
    const ease = (key: string, to: number[], k: number) => {
      const from = smooth.get(key);
      const v = from ? from.map((x, i) => x + (to[i] - x) * k) : to;
      smooth.set(key, v);
      return v;
    };
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const v = video.current;
      const g = c?.getContext("2d");
      if (!c || !g || !v?.videoWidth) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const [w, h] = [c.clientWidth, c.clientHeight];
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) [c.width, c.height] = [Math.round(w * dpr), Math.round(h * dpr)];
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const { facing, phase } = engine.store.get();
      // The picture covers the screen, and faces its owner like a mirror: the marks must follow.
      const k = Math.max(w / v.videoWidth, h / v.videoHeight);
      const [ox, oy] = [(w - v.videoWidth * k) / 2, (h - v.videoHeight * k) / 2];
      const X = (x: number) => (facing === "user" ? w - ox - x * v.videoWidth * k : ox + x * v.videoWidth * k);
      const Y = (y: number) => oy + y * v.videoHeight * k;
      const { seen } = watcher;
      const now = performance.now();
      const fresh = now - seen.at < seen.good;
      const light = getComputedStyle(c).getPropertyValue("--color-glace").trim() || "#9cdcff";
      const word = (text: string, x: number, y: number) => {
        g.font = "500 14px system-ui, sans-serif";
        const wide = g.measureText(text).width + 18;
        const at = Math.min(Math.max(x, 8), w - wide - 8);
        g.fillStyle = "rgb(5 7 11 / .72)";
        g.beginPath();
        g.roundRect(at, y - 13, wide, 26, 13);
        g.fill();
        g.fillStyle = "#eaf0f6";
        g.textBaseline = "middle";
        g.fillText(text, at + 9, y + 0.5);
      };

      const { thing } = seen;
      if (thing && fresh) {
        const [a, b] = [X(thing.x), X(thing.x + thing.w)];
        const [x1, y1, x2, y2] = ease("thing", [Math.min(a, b), Y(thing.y), Math.max(a, b), Y(thing.y + thing.h)], 0.22);
        const arm = Math.min(26, (x2 - x1) / 4, (y2 - y1) / 4);
        g.strokeStyle = light;
        g.lineWidth = 2;
        g.beginPath();
        for (const [x, y, sx, sy] of [[x1, y1, 1, 1], [x2, y1, -1, 1], [x1, y2, 1, -1], [x2, y2, -1, -1]]) {
          g.moveTo(x, y + sy * arm);
          g.lineTo(x, y);
          g.lineTo(x + sx * arm, y);
        }
        g.stroke();
        word(THINGS[thing.label].replace(/^./, (l) => l.toUpperCase()), x1, Math.max(y1 - 20, 84));
      } else smooth.delete("thing");

      if (fresh) {
        g.fillStyle = "#fff";
        g.shadowColor = light;
        g.shadowBlur = 12;
        seen.hands.forEach((hand, i) => {
          for (const t of TIPS) {
            const p = hand.points[t];
            if (!p) continue;
            const [x, y] = ease(`${i}-${t}`, [X(p.x), Y(p.y)], 0.45);
            g.beginPath();
            g.arc(x, y, 4, 0, Math.PI * 2);
            g.fill();
          }
        });
        g.shadowBlur = 0;
      }

      const held = hold.update(fresh ? seen.sign : null, now, phase === "parole");
      const palm = seen.hands[0]?.points[9];
      if (held && palm) {
        const [x, y] = ease("palm", [X(palm.x), Y(palm.y)], 0.35);
        g.lineWidth = 4;
        g.strokeStyle = "rgb(255 255 255 / .25)";
        g.beginPath();
        g.arc(x, y, 44, 0, Math.PI * 2);
        g.stroke();
        g.strokeStyle = light;
        g.beginPath();
        g.arc(x, y, 44, -Math.PI / 2, -Math.PI / 2 + held.share * Math.PI * 2);
        g.stroke();
        word(SIGN_WORDS[held.sign], x - 30, y - 66);
        if (held.done) {
          navigator.vibrate?.(40);
          act.current(held.sign);
        }
      } else smooth.delete("palm");
    };
    void begin();
    return () => {
      cancelAnimationFrame(frame);
      if (fade) clearTimeout(fade);
      setNote(null);
      watcher.stop();
      c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    };
  }, [on, video, canvas]);

  const toggle = () => {
    localStorage.setItem(WATCH_KEY, on ? "0" : "1");
    setOn(!on);
  };
  return { on, share, note, toggle };
}

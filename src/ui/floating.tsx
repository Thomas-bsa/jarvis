"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Profile } from "@/core/types";
import { canFloat } from "@/voice/appareil";
import { engine, useEngine } from "./engine";
import { Hologram } from "./hologram";
import { IconButton } from "./kit";
import { StateLine } from "./talk";
import { Tint } from "./tint";

// Delta in a small window that stays above the other applications, on a computer.

/** The small window is another document: it needs the same clothes. */
function dress(w: Window) {
  const root = w.document.documentElement;
  root.className = document.documentElement.className;
  root.lang = "fr";
  root.style.cssText = document.documentElement.style.cssText;
  w.document.title = "Delta";
  w.document.body.className = document.body.className;
  for (const sheet of document.styleSheets) {
    if (sheet.href) {
      const link = w.document.createElement("link");
      link.rel = "stylesheet";
      link.href = sheet.href;
      w.document.head.append(link);
    } else {
      const style = w.document.createElement("style");
      style.textContent = Array.from(sheet.cssRules, (r) => r.cssText).join("\n");
      w.document.head.append(style);
    }
  }
}

export function Floating({ profile }: { profile: Profile }) {
  const w = useEngine((s) => s.floating);
  const [ready, setReady] = useState<Window | null>(null);
  const vision = useEngine((s) => s.vision);

  useEffect(() => {
    if (!w) return;
    dress(w);
    // Its styles are already in the browser's memory: a breath is enough.
    const t = setTimeout(() => setReady(w), 60);
    return () => clearTimeout(t);
  }, [w]);

  // Leaving the page while Delta is looking: some browsers offer to open the window by themselves.
  useEffect(() => {
    if (!vision || !canFloat() || !("mediaSession" in navigator)) return;
    const action = "enterpictureinpicture" as MediaSessionAction;
    const set = (work: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, work);
      } catch {}
    };
    set(() => engine.effect({ do: "fenetre", on: true }, true));
    return () => set(null);
  }, [vision]);

  if (!w || ready !== w) return null;
  return createPortal(
    <>
      <Tint colour={profile.look.colour} />
      <Small tone={profile.tone} />
    </>,
    w.document.body
  );
}

function Small({ tone }: { tone: Profile["tone"] }) {
  const awake = useEngine((s) => s.phase !== "veille");
  const speaking = useEngine((s) => s.phase === "parole");
  const muted = useEngine((s) => s.muted);
  const sight = useEngine((s) => s.sight);
  const facing = useEngine((s) => s.facing);
  const last = useEngine((s) => s.lines[s.lines.length - 1]);
  const video = useRef<HTMLVideoElement>(null);

  // A window in the background no longer draws its pictures: Delta looks through this one.
  useEffect(() => {
    if (sight) engine.eyes.attach(video.current);
  }, [sight, facing]);

  const call = () => (!awake ? void engine.wake() : speaking && engine.hush());
  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-nuit text-encre">
      {sight && <video ref={video} autoPlay muted playsInline className={`absolute inset-0 size-full object-cover ${sight === "camera" && facing === "user" ? "-scale-x-100" : ""}`} />}
      <div className="relative flex min-h-0 flex-1 items-center justify-center pt-1">
        {!sight && (
          <button type="button" aria-label={awake ? "Interrompre Delta" : "Parler à Delta"} onClick={call} className="aspect-square h-full rounded-full">
            <Hologram className="relative size-full" points={1800} />
          </button>
        )}
      </div>
      <div className={`relative flex items-end gap-2 p-3 ${sight ? "bg-linear-to-t from-nuit to-transparent pt-10" : ""}`}>
        <div className="min-w-0 flex-1">
          <StateLine tone={tone} />
          {last && awake && <p className={`line-clamp-3 font-serif text-[0.9375rem] leading-snug ${last.who === "moi" ? "text-glace italic" : ""}`}>{last.text.slice(-180)}</p>}
        </div>
        {sight === "camera" && <IconButton icon="oeil" label="Regarde" onClick={() => engine.ask("Qu'est-ce que c'est ? Dis-le en une phrase, puis ce qu'il est utile d'en savoir.", "C'est quoi ?")} className="text-glace" />}
        {awake ? (
          <>
            <IconButton icon={muted ? "micro-coupe" : "micro"} label={muted ? "Rouvrir le micro" : "Couper le micro"} aria-pressed={!muted} onClick={() => engine.mute()} className={muted ? "" : "text-glace"} />
            <IconButton icon="fermer" label="Terminer la conversation" onClick={() => engine.sleep()} />
          </>
        ) : (
          <IconButton icon="micro" label="Parler à Delta" onClick={call} className="text-glace" />
        )}
      </div>
    </div>
  );
}

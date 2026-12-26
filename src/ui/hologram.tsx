"use client";

import { useEffect, useRef } from "react";
import { LIGHTS, voiceOf, type Rgb } from "@/core/look";
import type { Look, Shape } from "@/core/types";
import { engine } from "./engine";
import { Body, type Pose } from "./hologram-gl";

const near = (from: number, to: number, speed: number, dt: number) => from + (to - from) * (1 - Math.exp(-speed * dt));
const mixed = (from: Rgb, to: Rgb, dt: number) => from.map((x, i) => near(x, to[i], 3, dt)) as Rgb;

/**
 * Follows the conversation by itself: put it on screen, and it lives. `className` must place
 * it (relative or absolute). `look`: another appearance than the chosen one, to try it; it
 * is then always awake.
 */
export function Hologram({ className = "relative", points = 5200, look }: { className?: string; points?: number; look?: Look }) {
  const holder = useRef<HTMLDivElement>(null);
  const tried = useRef(look);
  useEffect(() => {
    tried.current = look;
  }, [look]);

  useEffect(() => {
    const box = holder.current!;
    // In the floating window, the page behind may be asleep: this one keeps the time.
    const view = (box.ownerDocument.defaultView ?? window) as Window & typeof globalThis;
    const canvas = box.ownerDocument.createElement("canvas");
    canvas.className = "absolute inset-0 size-full";
    canvas.setAttribute("aria-hidden", "true");
    const body = Body.make(canvas);
    if (!body) return; // the drawn Δ stays
    box.append(canvas);
    box.dataset.vivant = "";

    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const pose: Pose = { awake: 0, listen: 0, think: 0, speak: 0, mic: 0, voice: 0, bands: new Float32Array(24), gaze: [0, 0], lids: 1 };
    let shape: Shape | null = null;
    let mine: Rgb | null = null;
    let hers: Rgb | null = null;
    let time = 40;
    let birth = still.matches ? 1 : 0;
    let last = performance.now();
    let frame = 0;
    let blink = last + 3000;
    let pointer = { x: 0, y: 0, at: -Infinity };

    const paint = () => body.draw(time, birth, still.matches ? 0 : 1, pose);
    const resize = new view.ResizeObserver(([entry]) => {
      const dpr = Math.min(view.devicePixelRatio || 1, 2);
      const { width, height } = entry.contentRect;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      body.resize(canvas.width, canvas.height);
      // A new size empties the canvas, just before it is shown.
      if (shape) paint();
    });
    resize.observe(box);

    // A face follows what moves.
    const follow = (e: PointerEvent) => {
      const at = box.getBoundingClientRect();
      const side = (d: number) => Math.min(1, Math.max(-1, d));
      pointer = { x: side((e.clientX - at.left - at.width / 2) / (view.innerWidth / 2)), y: side((at.top + at.height / 2 - e.clientY) / (view.innerHeight / 2)), at: performance.now() };
    };
    view.addEventListener("pointermove", follow, { passive: true });

    const draw = (now: number) => {
      frame = view.requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;

      const wanted = tried.current ?? engine.look;
      if (shape && wanted.shape !== shape && birth > 0 && !still.matches) birth = Math.max(0, birth - dt / 0.45); // the points come apart…
      else if (wanted.shape !== shape) body.become((shape = wanted.shape), points); // …and come back as something else
      else birth = Math.min(1, birth + dt / 1.7);
      const [to, voices] = [LIGHTS[wanted.colour].glow, LIGHTS[voiceOf(wanted.colour)].glow];
      mine = mine ? mixed(mine, to, dt) : to;
      hers = hers ? mixed(hers, voices, dt) : voices;
      body.light(mine, hers);

      const { phase, muted } = engine.store.get();
      const voice = engine.audio.listen();
      const awake = phase !== "veille" || Boolean(tried.current);
      pose.awake = near(pose.awake, awake ? 1 : 0, 4, dt);
      pose.listen = near(pose.listen, phase === "ecoute" ? 1 : 0, 5, dt);
      pose.think = near(pose.think, phase === "reflexion" || phase === "reveil" ? 1 : 0, 4, dt);
      pose.speak = near(pose.speak, phase === "parole" || voice > 0.03 ? 1 : 0, 7, dt);
      pose.mic = near(pose.mic, muted ? 0 : engine.audio.micLevel, 14, dt);
      pose.voice = near(pose.voice, voice, shape === "visage" ? 26 : 16, dt);
      for (let i = 0; i < 24; i++) pose.bands[i] = near(pose.bands[i], engine.audio.bands[i], 22, dt);

      // Awake, it looks at you, or at your hand; lost in thought, a little above.
      const watching = awake && now - pointer.at < 4000 && !still.matches;
      const [gx, gy] = watching ? [pointer.x, pointer.y] : phase === "reflexion" ? [0.25, 0.4] : [0, 0];
      pose.gaze = [near(pose.gaze[0], gx, 3, dt), near(pose.gaze[1], gy, 3, dt)];
      if (now > blink + 200) blink = now + 2200 + Math.random() * 4200;
      const closed = !awake || (now > blink && !still.matches);
      pose.lids = near(pose.lids, closed ? 1 : 0, awake ? 28 : 3, dt);

      paint();
      // The halo breathes with the sound.
      box.style.setProperty("--lueur", String(0.16 + 0.2 * pose.awake + 0.5 * pose.voice + 0.3 * pose.mic * pose.listen));
      box.style.setProperty("--chaleur", `${Math.round(pose.speak * 100)}%`);
    };
    frame = view.requestAnimationFrame(draw);
    return () => {
      view.cancelAnimationFrame(frame);
      view.removeEventListener("pointermove", follow);
      resize.disconnect();
      canvas.remove();
      delete box.dataset.vivant;
      body.dispose();
    };
  }, [points]);

  return (
    <div ref={holder} aria-hidden className={`group/corps pointer-events-none ${className}`}>
      <div
        className="absolute inset-[4%] rounded-full"
        style={{
          opacity: "var(--lueur, .16)",
          background: "radial-gradient(closest-side, color-mix(in oklab, var(--halo-voix) var(--chaleur, 0%), var(--halo)) 0%, transparent 100%)",
          filter: "blur(6px)",
        }}
      />
      {/* Seen before the points of light arrive, and for good on devices without WebGL. */}
      <svg
        viewBox="0 0 100 100"
        className="absolute inset-[20%] opacity-40 transition-opacity duration-700 group-data-vivant/corps:opacity-0"
        fill="none"
        stroke="var(--color-glace)"
        strokeWidth="0.7"
      >
        <path d="M50 10 90 82H10Z M50 10 58 62 10 82 M58 62 90 82" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

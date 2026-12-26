"use client";

import { useEffect, useRef } from "react";
import { engine } from "./engine";
import { Body, type Pose } from "./hologram-gl";

const near = (from: number, to: number, speed: number, dt: number) => from + (to - from) * (1 - Math.exp(-speed * dt));

/** Follows the conversation by itself: put it on screen, and it lives. `className` must place it (relative or absolute). */
export function Hologram({ className = "relative", points = 5200 }: { className?: string; points?: number }) {
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = holder.current!;
    // In the floating window, the page behind may be asleep: this one keeps the time.
    const view = (box.ownerDocument.defaultView ?? window) as Window & typeof globalThis;
    const canvas = box.ownerDocument.createElement("canvas");
    canvas.className = "absolute inset-0 size-full";
    canvas.setAttribute("aria-hidden", "true");
    const body = Body.make(canvas, points);
    if (!body) return; // the drawn Δ stays
    box.append(canvas);
    box.dataset.vivant = "";

    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const pose: Pose = { awake: 0, listen: 0, think: 0, speak: 0, mic: 0, voice: 0, bands: new Float32Array(24) };
    let time = 40;
    let birth = still.matches ? 1 : 0;
    let last = performance.now();
    let frame = 0;

    const resize = new view.ResizeObserver(([entry]) => {
      const dpr = Math.min(view.devicePixelRatio || 1, 2);
      const { width, height } = entry.contentRect;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      body.resize(canvas.width, canvas.height);
    });
    resize.observe(box);

    const draw = (now: number) => {
      frame = view.requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;
      birth = Math.min(1, birth + dt / 1.7);
      const { phase, muted } = engine.store.get();
      const voice = engine.audio.listen();
      pose.awake = near(pose.awake, phase === "veille" ? 0 : 1, 4, dt);
      pose.listen = near(pose.listen, phase === "ecoute" ? 1 : 0, 5, dt);
      pose.think = near(pose.think, phase === "reflexion" || phase === "reveil" ? 1 : 0, 4, dt);
      pose.speak = near(pose.speak, phase === "parole" || voice > 0.03 ? 1 : 0, 7, dt);
      pose.mic = near(pose.mic, muted ? 0 : engine.audio.micLevel, 14, dt);
      pose.voice = near(pose.voice, voice, 16, dt);
      for (let i = 0; i < 24; i++) pose.bands[i] = near(pose.bands[i], engine.audio.bands[i], 22, dt);
      body.draw(time, birth, still.matches ? 0 : 1, pose);
      // The halo breathes with the sound.
      box.style.setProperty("--lueur", String(0.16 + 0.2 * pose.awake + 0.5 * pose.voice + 0.3 * pose.mic * pose.listen));
      box.style.setProperty("--chaleur", `${Math.round(pose.speak * 100)}%`);
    };
    frame = view.requestAnimationFrame(draw);
    return () => {
      view.cancelAnimationFrame(frame);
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
          background:
            "radial-gradient(closest-side, color-mix(in oklab, #ffb060 var(--chaleur, 0%), #6cc4ff) 0%, transparent 100%)",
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

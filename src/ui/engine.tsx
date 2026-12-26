"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type { Profile } from "@/core/types";
import { engine, type EngineState, type Phrase } from "@/voice/engine";
import { useStore } from "@/voice/store";

export { engine };

/** Reads the conversation's state. `pick` must return a value or a part of the state, never a new object. */
export const useEngine = <T,>(pick: (s: EngineState) => T): T => useStore(engine.store, pick);

export const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

const STALE = 5 * 60 * 1000;

/** Plugs the conversation into the application: one instance, present on every page. */
export function EngineHost({ profile, phrases }: { profile: Profile; phrases: Phrase[] }) {
  const router = useRouter();
  const path = usePathname();
  const fresh = useRef(0);

  useEffect(() => {
    engine.configure({ profile, phrases, refresh: () => router.refresh(), navigate: (to) => router.push(to) });
  }, [profile, phrases, router]);

  useEffect(() => {
    fresh.current = Date.now();
  }, [path]);

  // The service worker rings when Delta is closed, and brings back an open page.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    const open = (e: MessageEvent<{ delta?: string; path?: string }>) => {
      if (e.data?.delta === "ouvrir" && e.data.path?.startsWith("/")) router.push(e.data.path);
    };
    navigator.serviceWorker.addEventListener("message", open);
    return () => navigator.serviceWorker.removeEventListener("message", open);
  }, [router]);

  // A page left open must not show yesterday's agenda.
  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== "visible" || Date.now() - fresh.current < STALE) return;
      fresh.current = Date.now();
      router.refresh();
    };
    const timer = setInterval(look, 60000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [router]);

  // Keyboard: space to call or to interrupt, M for the microphone, Escape to say goodbye,
  // Ctrl K (or ⌘ K) for everything that can be asked, even from a field.
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        const { palette, tour } = engine.store.get();
        if (e.repeat || tour || (!palette && document.querySelector("dialog[open]"))) return;
        e.preventDefault();
        engine.palette();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTyping(e.target)) return;
      if (document.querySelector("dialog[open]")) return;
      const { phase } = engine.store.get();
      if (e.code === "Space") {
        // On a focused button, space already means "press this button".
        if ((e.target as HTMLElement).closest("button, a, summary, [role=slider]")) return;
        e.preventDefault();
        if (phase === "veille") void engine.wake();
        else engine.hush();
      } else if (e.code === "Escape") {
        if (engine.store.get().vision) void engine.vision(false);
        else engine.sleep();
      }
      else if (e.key === "m" || e.key === "M") engine.mute();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);

  return null;
}

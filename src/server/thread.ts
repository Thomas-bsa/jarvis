import "server-only";
import { scrub } from "@/core/secrets";
import type { Line, Profile } from "@/core/types";
import { db, newId } from "./db";
import { saveTalk, worthKeeping } from "./talks";

// A conversation that is not on a screen (Telegram, Siri) has nobody to remember where it
// was: its last lines wait here for the next sentence.

export interface Thread {
  id: string;
  start: string;
  lines: Line[];
}

/** After a while without a word, it is another conversation. */
export async function openThread(name: string): Promise<Thread> {
  const kept = await db.get("cache", name);
  if (kept && kept.until > Date.now()) return kept.value as Thread;
  return { id: newId(), start: new Date().toISOString(), lines: [] };
}

export async function keepThread(name: string, t: Thread, profile: Profile, minutes: number): Promise<void> {
  const lines = t.lines.slice(-60).map((l) => ({ ...l, text: scrub(l.text) }));
  await db.put("cache", name, { until: Date.now() + minutes * 60000, value: { ...t, lines } });
  if (worthKeeping(profile)) await saveTalk({ id: t.id, debut: t.start, lignes: t.lines }).catch((e) => console.error("thread", name, e));
}

export const forgetThread = (name: string) => db.remove("cache", name);

import "server-only";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { isOwner } from "../auth";
import { planNext } from "../horloge";

// What every action of the interface shares: only the owner may act, mistakes come back
// as a sentence, and the page shows the new state.

export interface Outcome {
  ok: boolean;
  error?: string;
  /** What was created, or something worth telling. */
  id?: string;
  say?: string;
}

/** Something the owner can put right. */
export class Invalid extends Error {}

export function need<T>(value: T | null | undefined | false | "", message: string): T {
  if (value === null || value === undefined || value === false || value === "") throw new Invalid(message);
  return value;
}

export const line = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
export const block = (v: unknown, max: number) => String(v ?? "").replace(/\r\n?/g, "\n").trim().slice(0, max);

export async function act(work: () => Promise<Omit<Outcome, "ok"> | void>, { plan = false } = {}): Promise<Outcome> {
  if (!(await isOwner())) redirect("/entrer");
  try {
    const result = await work();
    refresh();
    // The clock must know about the new times, but nobody needs to wait for that.
    if (plan) after(() => planNext());
    return { ok: true, ...result };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message };
    console.error("action", e);
    return { ok: false, error: "Delta n'a pas pu enregistrer. Vérifie ta connexion et réessaie." };
  }
}

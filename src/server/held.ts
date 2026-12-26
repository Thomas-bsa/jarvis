import "server-only";
import { db, newId, type Doc, type Kinds } from "./db";

// What cannot be undone waits here for the owner's own word: a tap on the screen, or a
// "yes" heard from them. Neither the model nor a page it has read can say it instead.

const PATIENCE = 10 * 60 * 1000;

type Held = Omit<Kinds["held"], "until">;

/** One thing waits at a time for each tool: a new draft takes the place of the last one. */
export async function hold(held: Held): Promise<string> {
  const before = (await db.all("held")).filter((h) => h.tool === held.tool || h.until < Date.now());
  await db.remove("held", ...before.map((h) => h.id));
  const id = newId();
  await db.put("held", id, { ...held, until: Date.now() + PATIENCE });
  return id;
}

export async function waiting(tool: string): Promise<Doc<"held"> | null> {
  return (await db.all("held", { newest: true })).find((h) => h.tool === tool && h.until > Date.now()) ?? null;
}

/** Takes it out of the waiting room. Only the first caller gets it: nothing is sent twice. */
export async function letGo(id: string): Promise<Doc<"held"> | null> {
  const held = await db.get("held", id);
  return held && (await db.remove("held", id)) && held.until > Date.now() ? held : null;
}

/** The owner has corrected what is waiting, without saying yes yet. */
export async function correct(id: string, change: Record<string, unknown>): Promise<boolean> {
  const held = await db.get("held", id);
  if (!held || held.until < Date.now()) return false;
  return Boolean(await db.patch("held", id, { args: { ...held.args, ...change }, until: Date.now() + PATIENCE }));
}

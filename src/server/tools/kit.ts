import "server-only";
import { fold } from "@/core/text";
import type { DeviceState, Place, Profile, Timing, ToolResult } from "@/core/types";

// How a capability is described to Gemini, and how its arguments are read back.
// Models make small mistakes (a number as text, a single item instead of a list…):
// the readers below forgive them.

type Schema = { type: string; description?: string; enum?: string[]; items?: Schema };
export type Args = Record<string, unknown>;

export interface ToolContext {
  profile: Profile;
  /** The last thing Delta saw, as a base64 JPEG. */
  image: string | null;
  /** What the device says of itself, when Delta is on a screen. */
  device?: DeviceState | null;
  /** The conversation going on. */
  talk?: string | null;
  /** The owner's own last words, as the device heard them. The model cannot write here. */
  said?: string | null;
  /** What Delta had said just before: a "yes" answers it. */
  asked?: string | null;
  /** Changes each time the owner says something new. */
  turn?: string | null;
  /** The owner touched the button: no need to ask. */
  sure?: boolean;
  /** From where Delta is being talked to. */
  place: Place;
}

export interface Tool {
  name: string;
  about: string;
  args?: Record<string, Schema>;
  required?: string[];
  /** Answers with what it has read in the owner's things. The log says that it did, never what was there: what is erased must not live on in it. */
  reads?: boolean;
  /** Arguments that the log leaves out: the text of a message or of a note, an identifier. */
  unlogged?: string[];
  /** Set when Delta keeps talking while the tool works: how the answer lands. */
  timing?: Timing;
  /** Cannot be undone: says what is about to happen, and waits for the owner's word. */
  asks?(args: Args, ctx: ToolContext): string | null;
  /** The owner's own words may already be the order, with no question left to ask. By default, those of a removal. */
  orders?(said: string | null | undefined): boolean;
  run(args: Args, ctx: ToolContext): Promise<ToolResult>;
}

export const text = (description: string): Schema => ({ type: "STRING", description });
export const num = (description: string): Schema => ({ type: "NUMBER", description });
export const flag = (description: string): Schema => ({ type: "BOOLEAN", description });
export const many = (description: string): Schema => ({ type: "ARRAY", description, items: { type: "STRING" } });
export const choice = (values: readonly string[], description: string): Schema => ({ type: "STRING", enum: [...values], description });

export const str = (v: unknown, max = 400): string => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");
export const strings = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === "string" ? v.split(/\s*[;\n]\s*/) : []).map((x) => str(x)).filter(Boolean).slice(0, 50);
export const bool = (v: unknown): boolean => v === true || v === "true" || v === "oui";
/** "non", "éteindre", "0"… Anything else means yes: that is what was asked. */
export const isOff = (v: unknown): boolean => v === false || /^(?:non|no|off|0|false|faux|etein\w*|desactiv\w*|coup\w*|ferm\w*|arret\w*|quitt\w*|sort\w*)\b/.test(fold(str(v)));
export function int(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? n : null;
}
export const oneOf = <T extends string>(v: unknown, values: readonly T[], fallback: T): T => (values.includes(v as T) ? (v as T) : fallback);

export const yes = (message: string, more: Omit<ToolResult, "ok" | "message"> = {}): ToolResult => ({ ok: true, message, ...more });
export const no = (message: string): ToolResult => ({ ok: false, message });

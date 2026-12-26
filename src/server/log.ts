import "server-only";
import { scrub, scrubAll } from "@/core/secrets";
import { clip } from "@/core/text";
import type { Place, ToolResult } from "@/core/types";
import { db } from "./db";
import { later } from "./later";

// Everything Delta does is written down, for the owner to read: no action in secret.
// Passwords and codes never get there.

/** How long the log is kept. */
export const LOG_DAYS = 60;

const inWords = (args: Record<string, unknown>) =>
  Object.values(scrubAll(args))
    .flatMap((v) => (v === null || v === undefined || v === "" || v === false ? [] : [Array.isArray(v) ? v.join(", ") : v === true ? "oui" : typeof v === "object" ? JSON.stringify(v) : String(v)]))
    .join(" · ")
    .replace(/\s+/g, " ");

export function writeDown(tool: string, args: Record<string, unknown>, result: Pick<ToolResult, "ok" | "message" | "changed">, place: Place): void {
  later(() =>
    db.add("log", {
      tool,
      what: clip(inWords(args), 240),
      said: clip(scrub(result.message).replace(/\s+/g, " "), 280),
      ok: result.ok,
      changed: Boolean(result.changed),
      place,
    })
  );
}

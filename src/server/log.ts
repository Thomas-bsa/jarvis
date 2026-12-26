import "server-only";
import { scrub, scrubAll } from "@/core/secrets";
import { asked, facts } from "@/core/story";
import { clip } from "@/core/text";
import type { Place, ToolResult } from "@/core/types";
import { db } from "./db";
import { later } from "./later";

// Everything Delta does is written down, for the owner to read: no action in secret.
// Passwords and codes never get there.

/** How long the log is kept. */
export const LOG_DAYS = 60;

export function writeDown(tool: string, args: Record<string, unknown>, result: Pick<ToolResult, "ok" | "message" | "changed">, place: Place): void {
  later(() =>
    db.add("log", {
      tool,
      what: clip(asked(scrubAll(args)), 240),
      said: clip(facts(scrub(result.message)), 280),
      ok: result.ok,
      changed: Boolean(result.changed),
      place,
    })
  );
}

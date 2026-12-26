import "server-only";
import { trace } from "@/core/story";
import type { Place, ToolResult } from "@/core/types";
import { db } from "./db";
import { later } from "./later";
import type { Tool } from "./tools/kit";

// Everything Delta does is written down, for the owner to read: no action in secret.
// Passwords and codes never get there, nor what it has read in the owner's things.

/** How long the log is kept. */
export const LOG_DAYS = 60;

export function writeDown(tool: Tool, args: Record<string, unknown>, result: Pick<ToolResult, "ok" | "message" | "changed">, place: Place): void {
  later(() => db.add("log", { tool: tool.name, ...trace(tool, args, result), ok: result.ok, changed: Boolean(result.changed), place }));
}

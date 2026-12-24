import "server-only";
import type { Timing, ToolResult } from "@/core/types";
import { agendaTools } from "./agenda";
import { deviceTools } from "./device";
import { healthTools } from "./health";
import { no, type Args, type Tool, type ToolContext } from "./kit";
import { listTools } from "./lists";
import { memoryTools } from "./memory";
import { mindTools } from "./mind";
import { protocolTools } from "./protocols";
import { worldTools } from "./world";

export const TOOLS: Tool[] = [...agendaTools, ...listTools, ...memoryTools, ...healthTools, ...worldTools, ...mindTools, ...protocolTools, ...deviceTools];
const byName = new Map(TOOLS.map((t) => [t.name, t]));

/** Tools that work while Delta keeps talking. */
export const ASIDE = TOOLS.filter((t) => t.timing).map((t) => t.name);

const declare = (t: Tool) => ({
  name: t.name,
  description: t.about,
  ...(t.args ? { parameters: { type: "OBJECT", properties: t.args, ...(t.required ? { required: t.required } : {}) } } : {}),
});

/** For a live conversation. Recent models can talk while a slow tool works. */
export const liveTools = (async: boolean) => TOOLS.map((t) => ({ ...declare(t), ...(async ? { behavior: t.timing ? "NON_BLOCKING" : "BLOCKING" } : {}) }));

/** For written exchanges; what needs the device on the spot is left out when nobody is there. */
export const writtenTools = (present: boolean) => TOOLS.filter((t) => present || !deviceTools.includes(t)).map(declare);

export async function runTool(name: string, args: Args, ctx: ToolContext): Promise<ToolResult & { timing?: Timing }> {
  const tool = byName.get(name);
  if (!tool) return no(`Je n'ai pas d'outil nommé ${name}.`);
  try {
    return { ...(await tool.run(args, ctx)), timing: tool.timing };
  } catch (e) {
    console.error("tool", name, e);
    return { ...no(`L'outil a échoué : ${(e as Error).message}`), timing: tool.timing };
  }
}

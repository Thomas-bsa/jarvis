import "server-only";
import { agrees, ordersRemoval } from "@/core/accord";
import { likeness } from "@/core/text";
import type { Place, Timing, ToolResult } from "@/core/types";
import { hold, letGo, waiting } from "../held";
import { writeDown } from "../log";
import { agendaTools } from "./agenda";
import { computerTools } from "./computer";
import { deviceTools } from "./device";
import { documentTools } from "./documents";
import { healthTools } from "./health";
import { no, type Args, type Tool, type ToolContext } from "./kit";
import { listTools } from "./lists";
import { mailTools } from "./mail";
import { memoryTools } from "./memory";
import { mindTools } from "./mind";
import { protocolTools } from "./protocols";
import { webTools } from "./web";
import { worldTools } from "./world";

/** Only for a conversation held in front of a screen. */
const HERE = [...computerTools, ...deviceTools];
export const TOOLS: Tool[] = [...agendaTools, ...mailTools, ...listTools, ...memoryTools, ...documentTools, ...healthTools, ...worldTools, ...webTools, ...mindTools, ...protocolTools, ...HERE];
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

/** For written exchanges; what needs the device on the spot is left out when nobody is in front of it. */
export const writtenTools = (place: Place) => TOOLS.filter((t) => place === "voix" || place === "ecrit" || !HERE.includes(t)).map(declare);

/** Tools that may wait for the owner's word: the device sends along what was heard, in full. */
export const GUARDED = TOOLS.filter((t) => t.asks || t.name === "mail_envoyer").map((t) => t.name);

type Outcome = ToolResult & { timing?: Timing };

export async function runTool(name: string, args: Args, ctx: ToolContext): Promise<Outcome> {
  const tool = byName.get(name);
  if (!tool) return no(`Je n'ai pas d'outil nommé ${name}.`);
  const result = await attempt(tool, args, ctx).catch((e: Error) => {
    console.error("tool", name, e);
    return no(`L'outil a échoué : ${e.message}`);
  });
  writeDown(tool, args, result, ctx.place);
  // Said aloud or touched on the screen: either way, the question on display has its answer.
  const settled = result.ok && !result.effect && GUARDED.includes(name);
  return { ...result, ...(settled ? { effect: { do: "regle" as const } } : {}), timing: tool.timing };
}

async function attempt(tool: Tool, args: Args, ctx: ToolContext): Promise<ToolResult> {
  const what = tool.asks?.(args, ctx);
  return what && !(await allowed(what, tool, ctx)) ? askFor(what, tool, args, ctx) : tool.run(args, ctx);
}

/** The owner ordered it, or said yes to the question that was asked about this very thing. */
async function allowed(what: string, tool: Tool, { sure, said, asked, turn }: ToolContext): Promise<boolean> {
  const orders = tool.orders ?? ordersRemoval;
  if (sure || orders(said)) return true;
  if (!agrees(said)) return false;
  const held = await waiting(tool.name);
  // The words that came before the question do not answer it.
  if (held && likeness(held.what, what) > 0.6) return !(turn && held.turn === turn) && Boolean(await letGo(held.id));
  return orders(asked);
}

/** Not said in so many words: a page or a message that Delta has read may be behind this. */
async function askFor(what: string, tool: Tool, args: Args, ctx: ToolContext): Promise<ToolResult> {
  if (ctx.place === "seul") return no(`Je ne le fais pas sans la personne : ${what}. Dis-lui de le demander elle-même.`);
  const held = await hold({ tool: tool.name, args, what, said: ctx.said ?? "", turn: ctx.turn ?? null, place: ctx.place });
  return {
    ...no(`Rien n'est fait encore. Demande : « Je vais ${what}, d'accord ? » Après un oui, recommence à l'identique ; la personne peut aussi toucher le bouton affiché.`),
    panel: { kind: "accord", title: "Avant de continuer", held, what, button: "Oui, fais-le" },
  };
}

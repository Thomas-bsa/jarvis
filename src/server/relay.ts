import "server-only";
import type { Effect, Line, NewPanel, Profile } from "@/core/types";
import { think, type Content, type Part } from "./gemini";
import { context, persona } from "./persona";
import { runTool, writtenTools } from "./tools";

// Delta without the live line: written messages, scheduled protocols, and the
// automatic fallback when the live voice is unavailable. Same mind, same tools.

export interface Reply {
  text: string;
  panels: NewPanel[];
  effects: Effect[];
  changed: boolean;
}

interface Request {
  profile: Profile;
  lines: Line[];
  image?: string | null;
  /** Is the owner in front of the screen? */
  present: boolean;
  /** The conversation these lines belong to. */
  talk?: string | null;
  timeout?: number;
}

export async function converse({ profile, lines, image = null, present, talk = null, timeout = 50000 }: Request): Promise<Reply> {
  const contents: Content[] = [];
  for (const l of lines.slice(-24)) {
    const role = l.who === "moi" ? "user" : "model";
    const last = contents[contents.length - 1];
    if (last?.role === role) last.parts.push({ text: l.text });
    else contents.push({ role, parts: [{ text: l.text }] });
  }
  while (contents[0]?.role === "model") contents.shift();
  if (!contents.length) contents.push({ role: "user", parts: [{ text: "Delta ?" }] });
  if (image) contents[contents.length - 1].parts.unshift({ inlineData: { mimeType: "image/jpeg", data: image } });

  const sentence = present ? lines.findLast((l) => l.who === "moi")?.text : null;
  const system = `${persona(profile, "ecrit")}\n\n${await context(profile, { talk, sentence })}`;
  const reply: Reply = { text: "", panels: [], effects: [], changed: false };
  const deadline = Date.now() + timeout;

  for (let round = 0; round < 6; round++) {
    const last = round === 5;
    const answer = await think({
      system,
      contents,
      tools: last ? [] : [{ functionDeclarations: writtenTools(present) }],
      effort: "LOW",
      timeout: Math.max(8000, deadline - Date.now()),
    });
    if (answer.text) reply.text = answer.text;
    if (!answer.calls.length) break;
    contents.push(answer.content);
    const parts: Part[] = await Promise.all(
      answer.calls.map(async (call) => {
        const r = await runTool(call.name, call.args ?? {}, { profile, image, talk });
        if (r.panel) reply.panels.push(r.panel);
        if (r.effect) reply.effects.push(r.effect);
        reply.changed ||= Boolean(r.changed);
        return { functionResponse: { ...(call.id ? { id: call.id } : {}), name: call.name, response: { [r.ok ? "output" : "error"]: r.message } } };
      })
    );
    contents.push({ role: "user", parts });
  }
  return reply;
}

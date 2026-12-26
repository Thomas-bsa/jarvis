import "server-only";
import { unprompted } from "@/core/brains";
import { scrub } from "@/core/secrets";
import { clip } from "@/core/text";
import type { DeviceState, Effect, Line, NewPanel, Place, Profile } from "@/core/types";
import { newId } from "./db";
import { GeminiError, think, type Content, type Part } from "./gemini";
import { context, persona } from "./persona";
import { runTool, writtenTools } from "./tools";

// Delta without the live line: written messages, scheduled protocols, and the
// automatic fallback when the live voice is unavailable. Same mind, same tools.

export interface Reply {
  text: string;
  panels: NewPanel[];
  effects: Effect[];
  changed: boolean;
  /** Another AI answered, because Google had nothing left to give. */
  by?: string;
}

interface Request {
  profile: Profile;
  lines: Line[];
  image?: string | null;
  /** Where the owner is: in front of the screen, on Telegram, or away ("seul"). */
  place: Exclude<Place, "voix">;
  /** The conversation these lines belong to. */
  talk?: string | null;
  device?: DeviceState | null;
  timeout?: number;
}

export async function converse({ profile, lines, image = null, place, talk = null, device = null, timeout = 50000 }: Request): Promise<Reply> {
  const contents: Content[] = [];
  for (const l of lines.slice(-24)) {
    const role = l.who === "moi" ? "user" : "model";
    const text = scrub(l.text);
    const last = contents[contents.length - 1];
    if (last?.role === role) last.parts.push({ text });
    else contents.push({ role, parts: [{ text }] });
  }
  while (contents[0]?.role === "model") contents.shift();
  if (!contents.length) contents.push({ role: "user", parts: [{ text: "Delta ?" }] });
  if (image) contents[contents.length - 1].parts.unshift({ inlineData: { mimeType: "image/jpeg", data: image } });

  const said = place === "seul" ? null : (lines.findLast((l) => l.who === "moi")?.text ?? null);
  const asked = lines.findLast((l) => l.who === "delta")?.text ?? null;
  const turn = place === "seul" ? null : newId();
  const system = `${persona(profile, place === "telegram" || place === "raccourci" ? place : "ecrit")}\n\n${await context(profile, { talk, sentence: said })}`;
  const reply: Reply = { text: "", panels: [], effects: [], changed: false };
  const deadline = Date.now() + timeout;
  let done: string[] = [];

  for (let round = 0; round < 6; round++) {
    const last = round === 5;
    const answer = await think({
      system,
      contents,
      tools: last ? [] : [{ functionDeclarations: writtenTools(place) }],
      effort: "LOW",
      timeout: Math.max(8000, deadline - Date.now()),
    }).catch((e) => {
      if (e instanceof GeminiError && done.length) return null;
      throw e;
    });
    if (!answer) {
      // The work is done, and only the words are missing: the tools have some of their own.
      reply.text = clip(done.map(unprompted).filter(Boolean).join("\n"), 900) || "C'est fait.";
      break;
    }
    if (answer.by) reply.by = answer.by;
    if (answer.text) reply.text = answer.text;
    if (!answer.calls.length) break;
    contents.push(answer.content);
    done = [];
    const parts: Part[] = await Promise.all(
      answer.calls.map(async (call) => {
        const r = await runTool(call.name, call.args ?? {}, { profile, image, talk, said, asked, turn, device, place });
        if (r.ok) done.push(r.message);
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

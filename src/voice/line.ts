import type { DeviceState, Line } from "@/core/types";

// A line is a way of talking with Delta. There are two: the direct one (live voice)
// and the relay (one exchange at a time), used when the direct one is unavailable.

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LineEvents {
  /** Someone is listening at the other end. */
  ready(info: { model: string; again: boolean }): void;
  /** The line dropped and is being repaired. */
  repairing(): void;
  /** What the owner said. Interim words may still change. */
  heard(text: string, interim: boolean): void;
  /** What Delta says, a few words at a time. */
  said(text: string): void;
  audio(pcm: Int16Array, rate: number): void;
  interrupted(): void;
  /** Delta has finished its turn. */
  turn(): void;
  tools(calls: ToolCall[]): void;
  cancelled(ids: string[]): void;
  /** Sources of a web search. */
  sources(links: { title: string; url: string }[]): void;
  /** Nothing more to hope for from this line. */
  lost(reason: string, trouble?: string): void;
}

export interface ToolAnswer {
  id: string;
  name: string;
  ok: boolean;
  message: string;
  timing?: "SILENT" | "WHEN_IDLE" | "INTERRUPT";
}

export interface TalkLine {
  readonly kind: "direct" | "relais";
  open(): Promise<void>;
  close(): void;
  /** 40 ms of microphone. */
  hear(pcm: Int16Array, level: number): void;
  /** The microphone has just been cut. */
  pause(): void;
  say(text: string): void;
  see(jpeg: string): void;
  answer(answers: ToolAnswer[]): void;
  /** Stop preparing what was about to be said. */
  hush?(): void;
}

export interface LineContext {
  /** Name of the conversation, for the server. */
  talk: string;
  device(): Promise<DeviceState>;
  /** The conversation so far, to resume it after a cut. */
  lines(): Line[];
  /** What Delta is looking at, in good quality. */
  image(): string | null;
}

export async function post<T>(url: string, body: unknown, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), ...init }).catch((e) => {
    // Browsers say this in English, each in its own way.
    throw init.signal?.aborted ? e : Object.assign(new Error("Je n'arrive pas à joindre le réseau."), { trouble: "reseau" });
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; trouble?: string };
  if (!res.ok) throw Object.assign(new Error(data.error ?? `Erreur ${res.status}`), { trouble: data.trouble, status: res.status });
  return data;
}

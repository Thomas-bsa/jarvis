import { breaths } from "@/core/text";
import type { Effect, Line, NewPanel } from "@/core/types";
import { readWav, toBase64, wavOf } from "./audio";
import { post, type LineContext, type LineEvents, type TalkLine } from "./line";

const SLICE = 40; // milliseconds
const PAUSE = 1100; // silence that ends a sentence
const LONGEST = 45000;

interface Answer {
  entendu: string | null;
  texte: string;
  panels: NewPanel[];
  effects: Effect[];
  changed?: boolean;
  /** Another AI, which has answered in Gemini's place. */
  par?: string;
}

export interface RelayEvents extends LineEvents {
  /** The server has already used the tools: only the results remain to be shown. */
  results(r: { panels: NewPanel[]; effects: Effect[]; changed: boolean; by?: string }): void;
  thinking(on: boolean): void;
  /** Is Delta still talking? */
  speaking(): boolean;
}

/**
 * The spare line. Delta listens until you stop talking, thinks, then answers with the
 * same voice: slower than the direct line, but it works when that one does not.
 */
export class RelayLine implements TalkLine {
  readonly kind = "relais" as const;
  private events: RelayEvents;
  private context: LineContext;
  private closed = false;
  private busy = false;
  private pending: string[] = [];
  private spoken: Int16Array[] = [];
  private talking = false;
  private voiced = 0;
  private quiet = 0;
  private noise = 0.02;
  private abort = new AbortController();
  private hushed = false;

  constructor(events: RelayEvents, context: LineContext) {
    this.events = events;
    this.context = context;
  }

  async open() {
    this.events.ready({ model: "relais", again: false });
  }
  close() {
    this.closed = true;
    this.abort.abort();
  }

  // ---------- Listening ----------

  hear(pcm: Int16Array, level: number) {
    // Without echo to worry about, half-duplex is simpler and surer.
    if (this.closed || this.busy || this.events.speaking()) {
      this.reset();
      return;
    }
    const loud = level > Math.max(0.07, this.noise * 2.6);
    if (!this.talking) {
      this.spoken.push(pcm);
      if (this.spoken.length > 10) this.spoken.shift(); // the start of the first word
      this.noise = this.noise * 0.97 + Math.min(level, 0.2) * 0.03;
      this.voiced = loud ? this.voiced + SLICE : 0;
      if (this.voiced >= 120) this.talking = true;
      this.quiet = 0;
      return;
    }
    this.spoken.push(pcm);
    this.quiet = loud ? 0 : this.quiet + SLICE;
    if (this.quiet >= PAUSE || this.spoken.length * SLICE > LONGEST) this.finish();
  }
  pause() {
    if (this.talking) this.finish();
  }
  private reset() {
    this.spoken = [];
    this.talking = false;
    this.voiced = 0;
    this.quiet = 0;
  }
  private finish() {
    const audio = toBase64(wavOf(this.spoken));
    const long = this.spoken.length * SLICE - this.quiet > 350;
    this.reset();
    if (long) void this.exchange({ audio });
  }

  say(text: string) {
    if (this.busy) this.pending.push(text);
    else void this.exchange({ text });
  }
  see() {
    // The current picture travels with each question.
  }
  answer() {}
  hush() {
    this.hushed = true;
  }

  // ---------- Thinking and speaking ----------

  private async exchange({ audio, text }: { audio?: string; text?: string }) {
    this.busy = true;
    this.events.thinking(true);
    try {
      const lignes: Line[] = this.context.lines().slice(-20);
      // The engine has already written down what was typed.
      if (text && lignes[lignes.length - 1]?.text !== text) lignes.push({ who: "moi", text });
      const r = await post<Answer>("/api/relais", { lignes, audio, image: this.context.image(), conversation: this.context.talk, appareil: await this.context.device() }, { signal: this.abort.signal });
      if (this.closed) return;
      if (r.entendu) this.events.heard(r.entendu, false);
      this.events.results({ panels: r.panels, effects: r.effects, changed: Boolean(r.changed), by: r.par });
      if (r.texte) await this.speak(r.texte);
      this.events.turn();
    } catch (e) {
      if (!this.closed) this.events.lost((e as Error).message, (e as { trouble?: string }).trouble);
    } finally {
      this.busy = false;
      if (!this.closed) this.events.thinking(false);
      const next = this.pending.shift();
      if (next && !this.closed) void this.exchange({ text: next });
    }
  }

  /** Sentence by sentence: the first one plays while the next ones are being prepared. */
  private async speak(text: string) {
    const parts = breaths(text);
    const sounds = parts.map(() => null as Promise<ArrayBuffer | null> | null);
    const fetchPart = (i: number) =>
      (sounds[i] ??= fetch("/api/voix/dire", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texte: parts[i] }),
        signal: this.abort.signal,
      })
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null));
    this.hushed = false;
    for (let i = 0; i < parts.length && !this.hushed; i++) {
      const current = fetchPart(i);
      if (i + 1 < parts.length) void fetchPart(i + 1);
      const data = await current;
      if (this.closed || this.hushed) return;
      const sound = data && readWav(data);
      this.events.said(`${i ? " " : ""}${parts[i]}`); // before the sound: captions follow the voice
      if (sound) this.events.audio(sound.pcm, sound.rate);
      // Even human voices run out of quota: the device's own voice takes over.
      if (!sound) await deviceVoice(parts[i], this.abort.signal);
    }
  }
}

function deviceVoice(text: string, signal: AbortSignal): Promise<void> {
  if (typeof speechSynthesis === "undefined") return Promise.resolve();
  return new Promise((done) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "fr-FR";
    u.voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith("fr")) ?? null;
    u.onend = u.onerror = () => done();
    signal.addEventListener("abort", () => speechSynthesis.cancel());
    speechSynthesis.speak(u);
    // Some browsers never say that they have finished.
    setTimeout(done, 1500 + text.length * 90);
  });
}

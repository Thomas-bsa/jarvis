import { Sentence, type Slice } from "@/core/gate";
import type { Engine } from "./engine";
import { LEAST, SENTENCES } from "./oreille";
import { createStore } from "./store";

// Three sentences read aloud, and the device knows its owner's voice.

export interface LessonState {
  step: "debut" | "prepare" | "phrase" | "essai" | "echec";
  /** Share of the download, 0 to 1. */
  share: number;
  /** Which sentence, from 0. */
  at: number;
  thinking: boolean;
  note: string | null;
  /** Loudness of the microphone, for the eye. */
  level: number;
  /** Who spoke last, once the voice is known. */
  heard: "toi" | "autre" | null;
}

const FIRST: LessonState = { step: "debut", share: 0, at: 0, thinking: false, note: null, level: 0, heard: null };

export class Lesson {
  readonly store = createStore<LessonState>(FIRST);
  private engine: Engine;
  private giveBack: (() => void) | null = null;
  private turn = 0;
  private prints: number[][] = [];
  private misses = 0;
  private sentence = new Sentence((speech, seconds) => void this.heard(speech, seconds));

  constructor(engine: Engine) {
    this.engine = engine;
  }

  async start(): Promise<void> {
    this.stop();
    const { turn } = this;
    this.prints = [];
    this.misses = 0;
    this.store.set({ ...FIRST, step: "prepare" });
    try {
      // The microphone first: browsers want it asked for during the tap itself.
      const back = await this.engine.borrowMic((s) => this.hear(s));
      if (turn !== this.turn) return back();
      this.giveBack = back;
      await this.engine.ear.prepare((share) => turn === this.turn && this.store.set({ share }));
      if (turn === this.turn) this.store.set({ step: "phrase" });
    } catch (e) {
      if (turn !== this.turn) return;
      this.stop();
      const { name, message } = e as Error;
      const why =
        name === "NotAllowedError"
          ? "Le micro est bloqué. Autorise-le dans les réglages du navigateur pour ce site."
          : name === "NotFoundError"
            ? "Aucun micro trouvé sur cet appareil."
            : message || "Cet appareil n'arrive pas à reconnaître une voix.";
      this.store.set({ step: "echec", note: why });
    }
  }

  stop() {
    this.turn++;
    this.giveBack?.();
    this.giveBack = null;
  }

  private hear(s: Slice) {
    const { step, thinking, level } = this.store.get();
    this.store.set({ level: Math.max(s.level, level * 0.82) });
    if ((step === "phrase" || step === "essai") && !thinking) this.sentence.push(s);
  }

  private async heard(speech: Int16Array, seconds: number): Promise<void> {
    const { step, at } = this.store.get();
    const { turn } = this;
    if (step === "essai" && seconds < 0.6) return;
    if (step === "phrase" && seconds < LEAST) return this.store.set({ note: "C'était un peu court. Lis la phrase en entier." });
    this.store.set({ thinking: true, note: null });
    const { ear } = this.engine;
    const print = await ear.printOf(speech).catch(() => null);
    if (turn !== this.turn) return;
    this.store.set({ thinking: false });
    if (!print) return this.store.set({ note: "Je n'ai pas bien entendu. Recommence, un peu plus près du micro." });
    if (step === "essai") return this.store.set({ heard: ear.score(print) >= ear.threshold ? "toi" : "autre" });
    if (!ear.isKin(print, this.prints)) {
      // Twice in a row: the odd one out may well be the first sentence.
      if (++this.misses < 2) return this.store.set({ note: "Cette voix ne ressemble pas à celle d'avant. Relis la phrase, sans personne qui parle à côté." });
      this.prints = [];
      this.misses = 0;
      return this.store.set({ at: 0, note: "Il y a trop de bruit autour, ou deux voix. On reprend depuis le début, au calme." });
    }
    this.misses = 0;
    this.prints.push(print);
    if (at + 1 < SENTENCES.length) return this.store.set({ at: at + 1 });
    this.engine.learnVoice(this.prints);
    this.store.set({ step: "essai", heard: null });
  }
}

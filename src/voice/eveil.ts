import { fold } from "@/core/text";

// Hands-free: "Delta, quel temps fait-il ?" wakes Delta up without a touch.
// Uses the browser's own speech recognition (Chrome, Edge), only while the page is open.

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  abort(): void;
}
type Maker = new () => Recognition;

const maker = (): Maker | undefined => {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

/** iPhones announce each start with a sound and stop after a few seconds: not usable there. */
export const canListenForName = () => Boolean(maker()) && !/iPhone|iPad|iPod/.test(navigator.userAgent);

/** What follows the name, or null when Delta was not called. */
export function afterName(heard: string): string | null {
  const m = /(?:^|\s)(?:dis |hey |he |ok |okay |bonjour |bonsoir |salut )?delta(?=\s|$)/.exec(fold(heard));
  if (!m) return null;
  // `fold` keeps one word per word: count them to cut the original text at the same place.
  const before = fold(heard).slice(0, m.index + m[0].length).split(" ").filter(Boolean).length;
  const words = heard.trim().split(/\s+/);
  let seen = 0;
  let i = 0;
  while (i < words.length && seen < before) seen += fold(words[i++]).split(" ").filter(Boolean).length;
  return words.slice(i).join(" ").replace(/^[\s,;:.!?-]+/, "");
}

export class NameWatch {
  private rec: Recognition | null = null;
  private on = false;
  private onCall: (said: string) => void;
  private onRefused: () => void;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(onCall: (said: string) => void, onRefused: () => void) {
    this.onCall = onCall;
    this.onRefused = onRefused;
  }

  start() {
    if (this.on || !canListenForName()) return;
    this.on = true;
    this.listen();
  }

  stop() {
    this.on = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const rec = this.rec;
    this.rec = null;
    if (rec) {
      rec.onend = rec.onresult = rec.onerror = null;
      rec.abort();
    }
  }

  private listen() {
    const Maker = maker();
    if (!this.on || !Maker || document.visibilityState === "hidden") {
      if (this.on) this.timer = setTimeout(() => this.listen(), 2000);
      return;
    }
    const rec = new Maker();
    rec.lang = "fr-FR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let text = "";
      let final = false;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        final ||= e.results[i].isFinal;
      }
      const rest = afterName(text);
      if (rest === null) return;
      if (this.timer) clearTimeout(this.timer);
      // Leave time to finish the sentence that follows the name.
      this.timer = setTimeout(() => this.call(rest), final ? 150 : 1300);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        this.stop();
        this.onRefused();
      }
    };
    rec.onend = () => {
      if (this.rec === rec && this.on) this.timer = setTimeout(() => this.listen(), 300);
    };
    this.rec = rec;
    try {
      rec.start();
    } catch {
      this.timer = setTimeout(() => this.listen(), 1500);
    }
  }

  private call(rest: string) {
    this.stop();
    this.onCall(rest);
  }
}

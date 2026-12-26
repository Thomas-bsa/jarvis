import { average, likeness, type Print } from "@/core/voiceprint";
import { MODELS } from "@/core/models";
import { isKept, loadModel } from "./modeles";
import type { Ask, Told } from "./oreille.worker";

// Knows its owner's voice. Everything happens on this device: the model runs here, and the
// print of the voice (a list of numbers, from which nobody can rebuild a sound) stays here.

const KEY = "delta-signature";
const MODEL = MODELS.voix.sha256.slice(0, 8);
/** How many corrections ("it was me") are kept besides the three first sentences. */
const EXTRAS = 5;

interface Signature {
  model: string;
  first: Print[];
  extras: Print[];
  /** Answer nobody else. */
  only: boolean;
}

/** To read aloud: every sound of French is somewhere in there. */
export const SENTENCES = [
  "Delta, apprends ma voix : je veux que tu me reconnaisses, même quand il y a du bruit autour de nous.",
  "Chaque matin, je bois un grand café près de la fenêtre, puis je regarde les oiseaux traverser le jardin.",
  "Dix-huit bateaux quittent le port à l'aube, et leurs voiles rouges disparaissent lentement derrière la digue.",
];
/** Speech needed in each of them, in seconds. */
export const LEAST = 2;
/** Two sentences of the same person are more alike than this, in the same room. */
const KIN = 0.42;

const round = (p: Print) => p.map((x) => Math.round(x * 1e4) / 1e4);

export class Ear {
  private signature: Signature | null = null;
  private worker: Worker | null = null;
  private waiting = new Map<number, (t: Told) => void>();
  private count = 0;
  private getting: Promise<void> | null = null;

  /** Reads what this device knows. */
  restore() {
    try {
      const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Signature | null;
      // Another model speaks another language.
      this.signature = kept?.model === MODEL && kept.first?.length ? kept : null;
    } catch {
      this.signature = null;
    }
  }
  private keep() {
    try {
      if (this.signature) localStorage.setItem(KEY, JSON.stringify(this.signature));
      else localStorage.removeItem(KEY);
    } catch {}
  }

  get known() {
    return Boolean(this.signature);
  }
  get only() {
    return Boolean(this.signature?.only);
  }
  setOnly(only: boolean) {
    if (!this.signature) return;
    this.signature.only = only;
    this.keep();
  }

  /**
   * Measured on 24 strangers of a public recording: 0.3 is wrong about 2 or 3 extracts of two
   * seconds out of a hundred, either way. A voice well recorded looks more like itself: a little
   * more can then be asked of it.
   */
  get threshold(): number {
    const first = this.signature?.first ?? [];
    if (first.length < 2) return 0.3;
    const alike = first.map((p, i) => likeness(p, average(first.filter((_, k) => k !== i))));
    return Math.min(0.32, Math.max(0.26, 0.42 * (alike.reduce((a, b) => a + b, 0) / alike.length)));
  }

  /** Does this sentence come from the same person as those before it? */
  isKin = (print: Print, before: Print[]) => !before.length || likeness(print, average(before)) >= KIN;

  // ---------- The model ----------

  isKept = () => isKept("voix");

  /** About 32 MB the first time, engine included. */
  prepare(onShare: (share: number) => void = () => {}): Promise<void> {
    this.getting ??= this.load(onShare).catch((e) => {
      this.getting = null;
      this.worker?.terminate();
      this.worker = null;
      throw e;
    });
    return this.getting;
  }

  private async load(onShare: (share: number) => void) {
    const file = new URL("onnxruntime-web/ort-wasm-simd-threaded.wasm", import.meta.url).toString();
    const [engine, model] = await Promise.all([
      fetch(file).then((r) => {
        if (!r.ok) throw new Error("Le moteur de reconnaissance ne se charge pas.");
        return r.arrayBuffer();
      }),
      loadModel("voix", (s) => onShare(s * 0.95)),
    ]);
    this.worker = new Worker(new URL("./oreille.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = ({ data }: MessageEvent<Told>) => {
      this.waiting.get(data.id)?.(data);
      this.waiting.delete(data.id);
    };
    await this.ask({ engine, model }, [engine, model.buffer]);
    onShare(1);
  }

  private ask(what: { engine: ArrayBuffer; model: Uint8Array } | { pcm: Int16Array }, give: Transferable[] = []): Promise<Told> {
    return new Promise((ok, no) => {
      if (!this.worker) return no(new Error("La reconnaissance de voix n'est pas prête."));
      const id = ++this.count;
      // A device short of memory may simply never answer.
      const late = setTimeout(() => this.waiting.delete(id) && no(new Error("Cet appareil met trop de temps à reconnaître une voix.")), "model" in what ? 45000 : 8000);
      this.waiting.set(id, (t) => {
        clearTimeout(late);
        if (t.error) no(new Error(t.error));
        else ok(t);
      });
      this.worker.postMessage({ id, ...what } satisfies Ask, give);
    });
  }

  async printOf(pcm: Int16Array): Promise<Print | null> {
    return (await this.ask({ pcm })).print ?? null;
  }

  // ---------- The owner ----------

  /** How much a print looks like the owner's. */
  score(print: Print): number {
    const { first, extras } = this.signature!;
    return Math.max(likeness(print, average(first)), ...extras.map((x) => likeness(print, x) - 0.04));
  }

  learn(first: Print[]) {
    this.signature = { model: MODEL, first: first.map(round), extras: [], only: true };
    this.keep();
  }

  /** "It was me": the voice of a cold, or of another room. */
  correct(print: Print) {
    if (!this.signature) return;
    this.signature.extras = [...this.signature.extras, round(print)].slice(-EXTRAS);
    this.keep();
  }

  forget() {
    this.signature = null;
    this.keep();
  }
}

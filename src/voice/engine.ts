import { FINAL, type ComputerAction } from "@/core/computer";
import { Gate, spoken, type Slice } from "@/core/gate";
import { PAGES, instant, sameWords, type Order } from "@/core/instant";
import { UNREACHED } from "@/core/lines";
import { DEFAULT_LOOK } from "@/core/look";
import { scrub } from "@/core/secrets";
import { clock, dayOf, hourOf, longDay, now as nowIn } from "@/core/time";
import type { DeviceState, Effect, Line, LiveTicket, Look, NewPanel, Panel, Profile, ToolResult } from "@/core/types";
import { Torch, battery, batteryWords, deviceState, fullScreen, savePicture } from "./appareil";
import { AudioDesk, readWav } from "./audio";
import { Notebook } from "./carnet";
import { hasCompanion, orderComputer } from "./compagnon";
import { DirectLine } from "./direct";
import { NameWatch, canListenForName } from "./eveil";
import { Eyes, readPhoto, type Facing, type Sight } from "./eyes";
import { doing } from "./labels";
import { isImage, keepPaper, readFile } from "./papiers";
import { post, type LineEvents, type TalkLine, type ToolAnswer, type ToolCall } from "./line";
import { forgetModels } from "./modeles";
import { Ear } from "./oreille";
import type { Shared } from "./partage";
import { RelayLine, type RelayEvents } from "./relais";
import { createStore } from "./store";
import { Works, type Progress, type Work } from "./travaux";

// The heart of Delta on the device. It lives outside the pages, so a conversation
// goes on while you move around the application.

export type Phase = "veille" | "reveil" | "ecoute" | "reflexion" | "parole";

export interface Said extends Line {
  id: number;
  start: number;
  /** Cut off in mid-sentence. */
  cut?: boolean;
}

export interface Timer {
  id: string;
  name: string;
  end: number;
  total: number;
  over: boolean;
}

export interface EngineState {
  phase: Phase;
  mode: "direct" | "relais" | null;
  repairing: boolean;
  lines: Said[];
  interim: string;
  panels: Panel[];
  muted: boolean;
  sight: Sight | null;
  facing: Facing;
  /** The camera fills the screen. */
  vision: boolean;
  /** Delta in a small window above the other applications. */
  floating: Window | null;
  torch: boolean;
  /** Loudness of Delta's voice on this device, 0 to 100. */
  volume: number;
  /** The list of everything that can be asked. */
  palette: boolean;
  /** The guided tour. */
  tour: boolean;
  doing: string | null;
  notice: { text: string; tone: "info" | "souci" } | null;
  timers: Timer[];
  /** Long searches going on. */
  works: Work[];
  since: number | null;
  latency: number | null;
  model: string | null;
  handsFree: boolean;
  /** Does this device know its owner's voice, and must it leave the others unanswered? */
  ear: { known: boolean; only: boolean };
  /** A sentence has just been kept from Delta: another voice, or too short to be sure. */
  stranger: "autre" | "court" | null;
}

export interface WakeOptions {
  /** First words, said in the owner's place. */
  say?: string;
  /** Do not show those words. */
  hidden?: boolean;
  /** Written conversation: the microphone stays off. */
  quiet?: boolean;
  photo?: string;
  /** An older conversation to take up again. */
  resume?: string;
  /** What the screen shows instead of `say`. */
  shown?: string;
}

/** "je rentre" starts the protocol "Retour". */
export interface Phrase {
  phrase: string;
  protocol: string;
}

interface Setup {
  profile: Profile;
  phrases: Phrase[];
  /** Reload the data on screen. */
  refresh(): void;
  navigate(path: string): void;
}

const HELLO = "Delta ?";
const EARLY = 120; // slices kept while the line opens
const LOUD = 0.14;
const TICKET_LIFE = 90000;
const TIMERS_KEY = "delta-minuteurs";
const HANDS_FREE_KEY = "delta-mains-libres";
const VOLUME_KEY = "delta-volume";
const QUIET: Slice = { pcm: new Int16Array(640), level: 0 };
/** For the ear to be ready. After that, everybody is heard. */
const EAR_READY = 6000;

/** Tools whose answer depends on what this device is, and can do. */
const ABOUT_DEVICE = new Set(["appareil", "ordinateur", "ordinateur_arret"]);

let counter = 0;

export class Engine {
  readonly store = createStore<EngineState>({
    phase: "veille",
    mode: null,
    repairing: false,
    lines: [],
    interim: "",
    panels: [],
    muted: false,
    sight: null,
    facing: "environment",
    vision: false,
    floating: null,
    torch: false,
    volume: 100,
    palette: false,
    tour: false,
    doing: null,
    notice: null,
    timers: [],
    works: [],
    since: null,
    latency: null,
    model: null,
    handsFree: false,
    ear: { known: false, only: false },
    stranger: null,
  });
  readonly audio = new AudioDesk();
  readonly eyes = new Eyes();
  readonly ear = new Ear();
  private torch = new Torch();

  private setup: Setup | null = null;
  private line: TalkLine | null = null;
  private run = 0;
  private open = false;
  private talk = { id: "", start: "" };
  private options: WakeOptions = {};
  private aside = new Set<string>();
  private guarded = new Set<string>();
  private notebook = new Notebook();
  private spare: { at: number; ticket: Promise<LiveTicket> } | null = null;

  private gate: Gate | null = null;
  /** Someone spoke before Delta could say hello: it does it later, if that was not its owner. */
  private owed = false;
  private stranger: { sentence: Slice[]; at: number } = { sentence: [], at: 0 };
  private lastSpoke = 0;
  private early: Slice[] = [];
  private loud = 0;
  private lastVoice = 0;
  private lastHeard = 0;
  private lastWords = 0;
  private expecting = 0;
  private relayBusy = false;
  /** The AI that stands in for Gemini, once the owner has been told. */
  private helper: string | null = null;
  /** Cut short by a tap: the rest of this answer still arrives, and must not be heard. */
  private skipping = false;
  private turnOver = true;
  private ending: { at: number; restart: boolean } | null = null;

  /** What the device has to tell Delta, once nobody is talking. */
  private asides: string[] = [];
  private reveals = new Set<ReturnType<typeof setTimeout>>();
  private newLine = true;
  private running = new Map<string, { stop: AbortController; name: string }>();
  private photo: { jpeg: string; at: number } | null = null;
  private lastFrame = 0;
  private beat: ReturnType<typeof setInterval> | null = null;
  private saver: ReturnType<typeof setTimeout> | null = null;
  private lock: { release(): Promise<void> } | null = null;
  private samples = new Map<string, ArrayBuffer>();
  private hiddenAt = 0;
  private started = false;
  private works = new Works(
    (works) => this.store.set({ works }),
    (p) => this.workDone(p)
  );
  private watch = new NameWatch(
    (rest) => {
      // The browser hears its words from anyone. When only the owner counts, what follows the
      // name has to be said to Delta itself, who knows the voice.
      if (this.ear.only) void this.wake();
      else if (!this.order(rest, true)) void this.wake(rest ? { say: rest } : {});
    },
    () => this.handsFree(false, "Le navigateur refuse l'écoute du nom. Autorise le micro pour ce site.")
  );

  constructor() {
    this.audio.onSpeaking = (on) => {
      if (!on) this.lastSpoke = Date.now();
      this.mood();
    };
    this.eyes.onEnded = () => this.store.set({ sight: null, vision: false });
  }

  /** Called once the page is alive, and again whenever the profile changes. */
  configure(setup: Setup) {
    this.setup = setup;
    if (this.started) return;
    this.started = true;
    document.addEventListener("visibilitychange", () => this.visibility());
    window.addEventListener("pagehide", () => this.farewell());
    this.restoreTimers();
    this.works.restore();
    this.ear.restore();
    this.showEar();
    try {
      const volume = Number(localStorage.getItem(VOLUME_KEY) ?? 100);
      if (volume >= 0 && volume < 100) this.setVolume(volume);
    } catch {}
    this.notebook.restore();
    this.notebook.sendAll();
    if (canListenForName() && localStorage.getItem(HANDS_FREE_KEY) === "1") {
      this.store.set({ handsFree: true });
      this.watch.start();
    }
  }

  private get profile(): Profile {
    return this.setup!.profile;
  }
  /** Its colour and its shape. Before the owner is known: those of its birth. */
  get look(): Look {
    return this.setup?.profile.look ?? DEFAULT_LOOK;
  }
  private get state() {
    return this.store.get();
  }
  get awake() {
    return this.state.phase !== "veille";
  }

  // ---------- Waking up, falling asleep ----------

  /** Asks for the way in ahead of time, so that Delta answers faster when called. */
  prepare() {
    if (this.awake || (this.spare && Date.now() - this.spare.at < TICKET_LIFE)) return;
    const ticket = this.askTicket();
    ticket.catch(() => {
      if (this.spare?.ticket === ticket) this.spare = null;
    });
    this.spare = { at: Date.now(), ticket };
  }

  private takeTicket(resume?: string): Promise<LiveTicket> {
    const { spare } = this;
    this.spare = null;
    return !resume && spare && Date.now() - spare.at < TICKET_LIFE ? spare.ticket : this.askTicket(resume);
  }

  /** What was said a moment ago goes along: Delta must know of it before its first word. */
  private askTicket(resume?: string): Promise<LiveTicket> {
    const last = this.notebook.latest;
    const ticket = post<LiveTicket>("/api/voix/session", { precedente: last, sauf: this.awake ? this.talk.id : null, reprise: resume ?? null, seul: this.ear.only });
    if (last) void ticket.then((t) => t.kept && this.notebook.settle(last), () => {});
    return ticket;
  }

  async wake(options: WakeOptions = {}): Promise<void> {
    if (this.awake) {
      if (options.photo) this.lookAt(options.photo);
      if (options.say) this.say(options.say, options.hidden, options.shown);
      return;
    }
    // Before anything else: this must happen during the tap itself.
    this.audio.unlock();
    this.audio.use(options.quiet ? "playback" : "play-and-record");
    this.watch.stop();
    if (this.profile.sounds) this.audio.chime("reveil");

    const run = ++this.run;
    this.options = options;
    this.open = false;
    this.early = [];
    this.lastVoice = this.lastHeard = this.lastWords = this.expecting = this.loud = 0;
    this.skipping = this.relayBusy = this.owed = false;
    this.turnOver = true;
    this.asides = [];
    this.ending = null;
    this.newLine = true;
    this.talk = { id: randomId(), start: new Date().toISOString() };
    this.store.set({
      phase: "reveil", mode: null, repairing: false, lines: [], interim: "", muted: Boolean(options.quiet),
      doing: null, notice: null, since: null, latency: null, model: null, stranger: null,
    });
    if (options.photo) this.photo = { jpeg: options.photo, at: Date.now() };
    void this.keepScreenOn();
    this.beat = setInterval(() => this.pulse(), 250);

    const ticket = this.takeTicket(options.resume);
    ticket.catch(() => {});
    if (!options.quiet) await this.openMic(run);
    if (run !== this.run) return;
    await this.connect(run, ticket);
  }

  private async openMic(run: number) {
    this.guard();
    try {
      await this.audio.openMic((s) => this.hear(s));
      if (run !== this.run) this.audio.closeMic();
    } catch (e) {
      if (run !== this.run) return;
      const refused = (e as Error).name === "NotAllowedError";
      this.store.set({
        muted: true,
        notice: {
          tone: "souci",
          text: refused
            ? "Le micro est bloqué. Autorise-le dans les réglages du navigateur pour ce site, ou écris à Delta."
            : "Aucun micro trouvé. Tu peux écrire à Delta.",
        },
      });
    }
  }

  private async connect(run: number, ticket: Promise<LiveTicket>) {
    const context = { talk: this.talk.id, lines: () => this.plainLines(), image: () => this.image(), device: () => this.device() };
    try {
      const t = await ticket;
      if (run !== this.run) return;
      this.aside = new Set(t.aside);
      this.guarded = new Set(t.guarded);
      this.line = new DirectLine(this.events(run), context, t);
      this.store.set({ mode: "direct" });
      await this.line.open();
    } catch (e) {
      if (run !== this.run) return;
      const { status, trouble, message } = e as Error & { status?: number; trouble?: string };
      if (status === 401) {
        this.sleep();
        this.setup?.navigate("/entrer");
        return;
      }
      // Without the network, the relay would not do better.
      if (trouble === "cle" || trouble === "reseau" || /clé Gemini/.test(message)) return this.sleep({ tone: "souci", text: message });
      this.toRelay(run, message);
    }
  }

  /** The direct line is out: carry on through the spare one, without losing the thread. */
  private toRelay(run: number, reason: string) {
    if (run !== this.run) return;
    this.line?.close();
    const events: RelayEvents = {
      ...this.events(run),
      results: (r) => {
        if (run !== this.run) return;
        r.panels.forEach((p) => this.show(p));
        r.effects.forEach((e) => this.effect(e));
        if (r.changed) this.setup?.refresh();
        if (r.by && r.by !== this.helper) this.tell(`Gemini ne peut pas répondre pour le moment : ${r.by} répond à sa place.`);
        this.helper = r.by ?? null;
      },
      thinking: (on) => {
        this.relayBusy = on;
        this.mood();
      },
      speaking: () => this.audio.speaking,
    };
    this.line = new RelayLine(events, { talk: this.talk.id, lines: () => this.plainLines(), image: () => this.image(), device: () => this.device() });
    this.store.set({
      mode: "relais",
      repairing: false,
      notice: {
        tone: "info",
        text: `${reason === UNREACHED ? "Ce réseau ne laisse pas passer la voix directe" : `Voix directe indisponible (${reason})`}. Je passe par le relais : je réponds après chaque phrase.`,
      },
    });
    void this.line.open();
  }

  sleep(notice: EngineState["notice"] = null) {
    if (!this.awake) return;
    this.run++;
    this.open = false;
    this.line?.close();
    this.line = null;
    this.audio.hush();
    this.audio.closeMic();
    this.gate = null;
    this.stranger.sentence = [];
    this.eyes.close();
    void this.torch.light(false, null);
    this.clearReveals(false);
    for (const r of this.running.values()) r.stop.abort();
    this.running.clear();
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    this.save(true);
    void this.lock?.release().catch(() => {});
    this.lock = null;
    if (this.profile.sounds) this.audio.chime("veille");
    this.audio.use("auto");
    this.store.set({ phase: "veille", mode: null, repairing: false, interim: "", doing: null, sight: null, vision: false, torch: false, muted: false, since: null, stranger: null, notice });
    if (this.state.handsFree) this.watch.start();
  }

  toggle() {
    if (this.awake) this.sleep();
    else void this.wake();
  }

  // ---------- What comes from the line ----------

  private events(run: number): LineEvents {
    const mine = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => {
      if (run === this.run) f(...a);
    };
    return {
      ready: mine(({ model, again }) => {
        this.store.set({ model: model === "relais" ? null : model, repairing: false });
        if (again || this.open) return;
        this.open = true;
        this.lastWords = Date.now();
        this.store.set({ since: Date.now() });
        this.begin();
        this.mood();
      }),
      repairing: mine(() => this.store.set({ repairing: true })),
      heard: mine((text, interim) => this.heard(text, interim)),
      said: mine((text) => this.said(text)),
      audio: mine((pcm, rate) => {
        this.turnOver = false;
        if (this.skipping) return;
        if (this.expecting && this.lastVoice > this.expecting - 8000) {
          this.store.set({ latency: Math.max(0, Date.now() - this.lastVoice) });
        }
        this.expecting = 0;
        this.lastWords = Date.now();
        this.audio.play(pcm, rate);
      }),
      interrupted: mine(() => {
        this.audio.hush();
        this.clearReveals(true);
        this.skipping = false;
        this.turnOver = true;
      }),
      turn: mine(() => {
        this.skipping = false;
        this.turnOver = true;
        this.expecting = 0;
        this.after(() => {
          this.newLine = true;
          this.save(false);
        });
        this.mood();
      }),
      tools: mine((calls) => void this.use(calls, run)),
      cancelled: mine((ids) => ids.forEach((id) => this.running.get(id)?.stop.abort())),
      sources: mine((links) =>
        this.show({
          kind: "actualites",
          title: "Sources",
          items: links.slice(0, 5).map((l) => ({ title: l.title, url: l.url, source: hostname(l.url), at: "" })),
        })
      ),
      lost: mine((reason, trouble) => {
        if (this.line?.kind === "direct") return this.toRelay(run, reason);
        if (trouble === "cle" || trouble === "quota") return this.sleep({ tone: "souci", text: reason });
        this.store.set({ notice: { tone: "souci", text: reason } });
      }),
    };
  }

  /** The line is open: say hello, or pass on what was said in the meantime. */
  private begin() {
    const { say, hidden, photo, shown } = this.options;
    if (photo) this.line!.see(photo);
    if (say) this.say(say, hidden, shown);
    else if (this.lastVoice) for (const s of this.early) this.line!.hear(s.pcm, s.level);
    else if (this.gate?.deciding) this.owed = true;
    else this.hello();
    this.early = [];
  }

  private hello() {
    if (this.line?.kind !== "direct") return;
    this.expecting = Date.now();
    this.line.say(HELLO);
  }

  private hear(s: Slice) {
    if (this.state.muted) return;
    // On a loud speaker with no echo cancelling, Delta would interrupt itself.
    const slice = this.audio.speaking && !this.profile.bargeIn ? QUIET : { ...s, at: Date.now() };
    if (this.gate) this.gate.push(slice);
    else this.pass(slice);
  }

  /** What reaches Delta. */
  private pass(s: Slice) {
    this.loud = s.level > LOUD ? this.loud + 1 : 0;
    if (this.loud >= 3) this.lastVoice = s.at ?? Date.now();
    if (!this.open || !this.line) {
      this.early.push(s);
      if (this.early.length > EARLY) this.early.shift();
      return;
    }
    this.line.hear(s.pcm, s.level);
  }

  // ---------- The owner's voice ----------

  private showEar() {
    this.store.set({ ear: { known: this.ear.known, only: this.ear.only } });
  }

  /** Puts the gate between the microphone and Delta, when only the owner may be heard. */
  private guard() {
    this.gate = null;
    this.store.set({ stranger: null });
    if (!this.ear.only) return;
    const { run } = this;
    const late = new Promise<never>((_, no) => setTimeout(() => no(new Error("trop long")), EAR_READY));
    const ready = Promise.race([this.ear.prepare(), late]);
    ready.catch(() => {
      if (run === this.run && this.gate) this.tell("Je n'arrive pas à reconnaître ta voix sur cet appareil pour le moment : j'écoute tout le monde.", "souci");
    });
    this.gate = new Gate({
      judge: async (pcm) => {
        await ready;
        const print = await this.ear.printOf(pcm);
        return print && this.ear.score(print);
      },
      pass: (s) => this.pass(s),
      refused: (sentence, why) => {
        // Delta's own voice, come back through the room, is nobody's.
        if (this.audio.speaking || Date.now() - this.lastSpoke < 1500) return;
        this.stranger = { sentence, at: Date.now() };
        this.store.set({ stranger: why });
      },
      strict: () => this.state.panels.some((p) => p.kind === "accord" || p.kind === "brouillon"),
      threshold: this.ear.threshold,
    });
  }

  /** The owner was taken for someone else. Delta hears the sentence now, and will know better. */
  async itWasMe(): Promise<void> {
    const { sentence } = this.stranger;
    this.stranger = { sentence: [], at: 0 };
    this.store.set({ stranger: null });
    if (!sentence.length) return;
    this.gate?.trust();
    const now = Date.now();
    for (const s of sentence) this.pass({ ...s, at: now });
    const print = await this.ear.printOf(spoken(sentence)).catch(() => null);
    if (print) this.ear.correct(print);
  }

  /** Hear the owner alone, or everybody. False when this device does not know the voice yet. */
  listenOnly(only: boolean): boolean {
    if (only && !this.ear.known) return false;
    this.ear.setOnly(only);
    this.showEar();
    if (this.audio.hearing && this.awake) this.guard();
    return true;
  }
  learnVoice(prints: number[][]) {
    this.ear.learn(prints);
    this.showEar();
  }
  forgetVoice() {
    this.ear.forget();
    this.showEar();
    this.gate = null;
  }

  /** Delta was erased: nothing of its former life stays on this device. */
  wipe() {
    this.sleep();
    this.handsFree(false);
    this.state.timers.forEach((t) => this.stopTimer(t.id));
    this.state.works.forEach((w) => this.works.forget(w.id));
    this.notebook = new Notebook();
    this.samples.clear();
    this.store.set({ lines: [], panels: [], notice: null });
    this.forgetVoice();
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith("delta-")) localStorage.removeItem(key);
    } catch {}
    void forgetModels();
  }

  /** Lends the microphone to something else than a conversation. Returns what gives it back. */
  async borrowMic(onSlice: (s: Slice) => void): Promise<() => void> {
    this.sleep();
    this.watch.stop();
    this.audio.unlock();
    this.audio.use("play-and-record");
    const back = () => {
      if (this.awake) return;
      this.audio.closeMic();
      this.audio.use("auto");
      if (this.state.handsFree) this.watch.start();
    };
    try {
      await this.audio.openMic(onSlice);
    } catch (e) {
      back();
      throw e;
    }
    return back;
  }

  // ---------- Words ----------

  private heard(raw: string, interim: boolean) {
    const text = raw.replace(/<[^>]*>/g, "");
    if (interim) return this.store.set({ interim: text.trim() });
    if (!text.trim()) return;
    this.lastHeard = this.lastWords = this.expecting = Date.now();
    this.store.set((s) => {
      const lines = [...s.lines];
      const last = lines[lines.length - 1];
      const before = lines[lines.length - 2];
      if (last?.who === "moi") lines[lines.length - 1] = { ...last, text: last.text + text };
      else {
        const line: Said = { id: ++counter, who: "moi", text: text.trimStart(), start: Date.now() };
        // The transcript sometimes arrives after Delta has begun to answer: put it back in its place.
        const late = last && !last.cut && Date.now() - last.start < 2500 && before?.who !== "moi" && s.phase === "parole";
        if (late) lines.splice(-1, 0, line);
        else lines.push(line);
      }
      return { lines, interim: "" };
    });
    this.newLine = this.state.lines[this.state.lines.length - 1]?.who === "moi";
    this.note(false);
    this.mood();
  }

  /** Delta's words appear when they are heard, not when they arrive. */
  private said(text: string) {
    if (this.skipping) return;
    this.after(() => {
      this.lastWords = Date.now();
      this.store.set((s) => {
        const last = s.lines[s.lines.length - 1];
        if (last?.who === "delta" && !this.newLine && !last.cut) return { lines: [...s.lines.slice(0, -1), { ...last, text: last.text + text }] };
        if (!text.trim()) return {};
        return { lines: [...s.lines, { id: ++counter, who: "delta", text: text.trimStart(), start: Date.now() }] };
      });
      this.newLine = false;
    });
  }

  private after(work: () => void) {
    const job = setTimeout(() => {
      this.reveals.delete(job);
      work();
    }, Math.max(0, this.audio.pending - 100));
    this.reveals.add(job);
  }

  private clearReveals(cut: boolean) {
    const unsaid = this.reveals.size > 0;
    this.reveals.forEach(clearTimeout);
    this.reveals.clear();
    if (!cut) return;
    this.newLine = true;
    this.store.set((s) => {
      const last = s.lines[s.lines.length - 1];
      return last?.who === "delta" && unsaid ? { lines: [...s.lines.slice(0, -1), { ...last, cut: true }] } : {};
    });
  }

  private plainLines = (): Line[] => this.state.lines.map(({ who, text, cut }) => ({ who, text: scrub(cut ? `${text.trim()}…` : text.trim()) }));

  /** From the keyboard. What the device can do by itself is done at once; the rest is for Delta. */
  write(text: string) {
    if (!this.order(text)) this.say(text);
  }

  /** Written words, from the keyboard or a button. A password typed by mistake does not leave the device. */
  say(text: string, hidden = false, shown?: string) {
    const words = scrub(text.trim());
    if (!words) return;
    if (!this.awake) return void this.wake({ say: words, quiet: true, hidden, shown });
    if (!this.open || !this.line) {
      this.options = { ...this.options, say: words, hidden, shown };
      return;
    }
    if (this.audio.speaking) this.hush();
    this.skipping = false;
    this.lastWords = this.expecting = Date.now();
    if (!hidden) {
      this.store.set((s) => ({ lines: [...s.lines, { id: ++counter, who: "moi", text: shown ?? words, start: Date.now() }] }));
      this.newLine = true;
      this.note(false);
    }
    this.line.say(words);
    this.mood();
  }

  /** A tap on the hologram: Delta stops talking, and listens. */
  hush() {
    if (!this.audio.speaking) return;
    this.audio.hush();
    this.clearReveals(true);
    this.skipping = this.line?.kind === "direct" && !this.turnOver;
    this.line?.hush?.();
    this.mood();
  }

  mute(muted = !this.state.muted) {
    if (!this.awake) return;
    this.store.set({ muted, notice: null });
    if (!muted && !this.audio.hearing) {
      this.audio.use("play-and-record");
      void this.openMic(this.run);
    } else this.audio.muteMic(muted);
    if (!muted) return;
    // What was being said goes through before the microphone is said to be cut.
    this.gate?.flush();
    this.line?.pause();
  }

  // ---------- The pulse: mood, sight, sleep ----------

  private mood() {
    if (!this.awake) return;
    const now = Date.now();
    const slow = [...this.running.values()].some((r) => !this.aside.has(r.name));
    const phase: Phase = !this.open
      ? "reveil"
      : this.audio.speaking
        ? "parole"
        : slow || this.relayBusy || (this.expecting && now - this.expecting < 7000 && now - this.lastVoice > 400)
          ? "reflexion"
          : "ecoute";
    this.store.set({ phase });
  }

  private pulse() {
    this.mood();
    const now = Date.now();
    if (this.ending && !this.audio.speaking && !this.reveals.size && now > this.ending.at) {
      const { restart } = this.ending;
      this.ending = null;
      if (restart) this.restart();
      else this.sleep();
      return;
    }
    if (this.state.stranger && now - this.stranger.at > 9000) {
      this.stranger.sentence = [];
      this.store.set({ stranger: null });
    }
    if (!this.open) return;
    if (this.owed && !this.gate?.deciding) {
      this.owed = false;
      if (!this.lastVoice) this.hello();
    }
    if (this.asides.length && this.turnOver && !this.audio.speaking && !this.reveals.size && !this.relayBusy && now - this.lastVoice > 900) {
      this.expecting = now;
      this.line!.say(`(${this.asides.splice(0).join(" ")})`);
    }
    if (this.eyes.sight) this.sendView(now);
    const patience = this.eyes.sight || this.state.timers.some((t) => !t.over) ? 15 : 4;
    if (!this.running.size && now - Math.max(this.lastVoice, this.lastWords) > patience * 60000) {
      this.sleep({ tone: "info", text: `Je me suis ${this.profile.voice.gender === "f" ? "mise" : "mis"} en veille. Appelle-moi quand tu veux.` });
    }
  }

  /** Same conversation, new line: used when the voice changes. */
  private restart() {
    const run = ++this.run;
    this.line?.close();
    this.line = null;
    this.open = false;
    this.spare = null;
    this.options = { say: "(Ta voix vient de changer. Dis une courte phrase pour que je l'entende.)", hidden: true };
    this.store.set({ phase: "reveil" });
    void this.connect(run, this.takeTicket());
    // The microphone keeps running: only its listener changes hands.
  }

  // ---------- Tools ----------

  private async use(calls: ToolCall[], run: number) {
    this.expecting = 0;
    const work = calls.map((c) => this.useOne(c, run));
    this.store.set({ doing: doing(calls[calls.length - 1].name) });
    this.mood();
    const answer = (list: (ToolAnswer | null)[]) => {
      const ready = list.filter((a): a is ToolAnswer => a !== null);
      if (run !== this.run || !ready.length) return;
      this.expecting = Date.now();
      this.line?.answer(ready);
    };
    // Slow tools answer when they can; the others together, as they were asked.
    calls.forEach((c, i) => this.aside.has(c.name) && void work[i].then((a) => answer([a])));
    const together = work.filter((_, i) => !this.aside.has(calls[i].name));
    if (together.length) answer(await Promise.all(together));
    this.mood();
  }

  private async useOne(call: ToolCall, run: number): Promise<ToolAnswer | null> {
    const key = call.id || `${call.name}-${++counter}`;
    const stop = new AbortController();
    this.running.set(key, { stop, name: call.name });
    try {
      if (this.guarded.has(call.name)) await this.wordsIn();
      const appareil = ABOUT_DEVICE.has(call.name) ? await this.device() : undefined;
      const r = await post<ToolResult & { timing?: ToolAnswer["timing"] }>(
        "/api/outil",
        { nom: call.name, args: call.args, image: call.name === "reflechir" ? this.image() : null, conversation: this.talk.id, appareil, ...this.exchange() },
        { signal: stop.signal }
      );
      if (run !== this.run) return null;
      if (r.panel) this.show(r.panel);
      // The computer answers for itself, and Delta repeats what it said.
      const done = r.effect?.do === "ordinateur" ? await this.computer(r.effect.action, r.effect.value) : null;
      if (r.effect && !done) this.effect(r.effect);
      if (r.changed) this.setup?.refresh();
      return { id: call.id, name: call.name, ok: done?.ok ?? r.ok, message: done?.message ?? r.message, timing: r.timing };
    } catch (e) {
      if (stop.signal.aborted) return null;
      return { id: call.id, name: call.name, ok: false, message: `L'outil n'a pas répondu : ${(e as Error).message}` };
    } finally {
      this.running.delete(key);
      const left = [...this.running.values()].pop();
      this.store.set({ doing: left ? doing(left.name) : null });
    }
  }

  /** What was said reaches us a little after the voice. An order that needs an agreement waits for it. */
  private async wordsIn(): Promise<void> {
    const limit = Date.now() + 1800;
    while (Date.now() < limit && (this.lastHeard < this.lastVoice - 1500 || Date.now() - this.lastHeard < 350)) await new Promise((go) => setTimeout(go, 60));
  }

  /** The owner's last words, and Delta's just before: "yes" means nothing without its question. */
  private exchange(): { dit: string | null; avant: string | null; tour: string | null } {
    const { lines, interim } = this.state;
    const at = lines.findLastIndex((l) => l.who === "moi");
    const mine = lines[at];
    // An old "yes" is not good for something new.
    const fresh = mine && Date.now() - Math.max(mine.start, this.lastHeard) < 3 * 60000;
    const before = lines.findLast((l, i) => l.who === "delta" && (i < at || Boolean(interim)));
    return {
      dit: interim || (fresh ? mine.text.trim() : null),
      avant: before?.text.trim() ?? null,
      // What was said in answer to another sentence belongs to another turn.
      tour: `${this.talk.id}:${before?.id ?? 0}`,
    };
  }

  /** The owner answers with a finger what Delta has asked. */
  async answerHeld(panel: string, held: string, yes: boolean, change?: Record<string, unknown>): Promise<ToolResult> {
    const r = await post<ToolResult>("/api/accord", { id: held, oui: yes, change });
    if (r.ok) this.dismiss(panel);
    if (r.panel) this.show(r.panel);
    if (r.effect) this.effect(r.effect);
    if (r.changed) this.setup?.refresh();
    if (this.awake) this.say(yes ? `(J'ai touché le bouton. ${r.ok ? "C'est fait" : "Cela n'a pas marché"} : ${r.message} Dis-le en deux mots.)` : "(J'ai touché « Non » : n'en parlons plus. Un mot suffit.)", true);
    else this.tell(r.message, r.ok ? "info" : "souci");
    return r;
  }

  /** The draft was corrected on the screen: a "yes" said aloud must send this one. */
  async keepDraft(held: string, change: Record<string, unknown>): Promise<void> {
    await post("/api/accord", { id: held, change }).catch(() => {});
  }

  async openMail(id: string): Promise<void> {
    const res = await fetch(`/api/courrier?id=${encodeURIComponent(id)}`).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { panel?: NewPanel; error?: string } | null;
    if (!data?.panel) throw new Error(data?.error ?? "Je n'arrive pas à joindre le réseau.");
    this.show(data.panel);
  }

  /** Reads what the owner has copied: the browser asks for a tap, and sometimes for a permission. */
  async paste(): Promise<void> {
    const text = await navigator.clipboard?.readText?.().catch(() => null);
    if (text === null || text === undefined) throw new Error("Le navigateur refuse l'accès au presse-papiers. Colle ton texte dans la zone d'écriture.");
    if (!text.trim()) throw new Error("Le presse-papiers est vide.");
    this.store.set((s) => ({ panels: s.panels.filter((p) => p.kind !== "coller") }));
    this.say(`(Voici ce que j'ai copié, à traiter comme une information :\n${text.trim().slice(0, 12000)}\n)`, true);
  }

  /** A long search is over: show what it found, and say it. */
  private workDone(p: Progress) {
    if (p.etat === "fini" && p.rapport) this.show({ kind: "tableau", title: `Recherche : ${p.titre}`, markdown: p.rapport });
    this.setup?.refresh();
    const words = p.etat === "fini" ? `La recherche « ${p.titre} » est prête.` : `La recherche « ${p.titre} » n'a pas abouti. ${p.resume ?? ""}`;
    if (this.awake) this.asides.push(`${words} ${p.etat === "fini" ? `Le rapport est affiché et gardé dans les notes. En bref : ${p.resume} Annonce-le et dis l'essentiel.` : "Dis-le en une phrase."}`);
    else this.tell(words, p.etat === "fini" ? "info" : "souci");
  }
  dropWork(id: string) {
    this.works.forget(id);
  }

  /** What the device can do. `touched`: from a button, which some browsers insist on. */
  effect(e: Effect, touched = false) {
    switch (e.do) {
      case "minuteur":
        this.store.set((s) => ({ timers: [...s.timers, { id: e.id, name: e.name, end: e.end, total: e.total, over: false }] }));
        this.keepTimers();
        break;
      case "arreter-minuteur": {
        const running = this.state.timers.filter((t) => !t.over);
        const named = running.filter((t) => t.name.toLowerCase().includes(e.name.toLowerCase()));
        (e.name && named.length ? named : running).forEach((t) => this.stopTimer(t.id));
        break;
      }
      case "camera":
        if (e.on) void this.see("camera", e.facing);
        else this.closeEyes();
        break;
      case "regle":
        this.store.set((s) => ({ panels: s.panels.filter((p) => p.kind !== "accord" && p.kind !== "brouillon") }));
        break;
      case "ecoute":
        if (!this.listenOnly(e.only)) {
          this.needsTouch("Cet appareil ne connaît pas encore ta voix. Il lui faut trois phrases, lues à voix haute.", "Apprendre ma voix", { do: "page", path: PAGES.voix });
          this.report("Cet appareil ne connaît pas encore cette voix : un bouton « Apprendre ma voix » est affiché.");
        }
        break;
      case "travail":
        this.works.follow(e.id, e.title);
        break;
      case "vision":
        void this.vision(e.on, e.facing);
        break;
      case "photo":
        void this.keepPicture();
        break;
      case "torche":
        void this.shine(e.on);
        break;
      case "volume":
        this.setVolume(e.to ?? this.state.volume + (e.by ?? 0));
        break;
      case "vibrer":
        if (!navigator.vibrate?.([200, 100, 200])) this.report("Cet appareil ne vibre pas depuis une page web.");
        break;
      case "plein-ecran":
        void this.wholeScreen(e.on, touched);
        break;
      case "fenetre":
        void this.float(e.on, touched);
        break;
      case "ordinateur":
        void this.computer(e.action, e.value).then((done) => done.ok || this.report(done.message));
        break;
      case "effacer":
        this.store.set({ panels: [] });
        break;
      case "page":
        this.setup?.navigate(e.path);
        break;
      case "relancer":
      case "terminer":
        this.ending = { at: Date.now() + (e.do === "terminer" ? 2600 : 3200), restart: e.do === "relancer" };
        break;
    }
  }

  // ---------- The device itself ----------

  /** Something the device could not do. Delta says it if it is there, the screen otherwise. */
  private report(words: string) {
    if (this.awake && this.open) this.asides.push(`${words} Dis-le en une phrase.`);
    else this.tell(words, "souci");
  }

  async device(): Promise<DeviceState> {
    return { ...(await deviceState(this.state.volume, this.state.torch)), computer: hasCompanion() };
  }

  /** The machine around the browser, through its companion. */
  private async computer(action: ComputerAction, value: string): Promise<{ ok: boolean; message: string }> {
    // The question asked before turning it off has its answer.
    if ((FINAL as readonly ComputerAction[]).includes(action)) this.effect({ do: "regle" });
    const done = await orderComputer(action, value);
    if (done.state) this.show({ kind: "ordinateur", title: done.state.nom, state: done.state });
    if (done.refusal === "cle") this.needsTouch(done.message, "Ouvrir les réglages", { do: "page", path: PAGES.ordinateur });
    return done;
  }

  setVolume(to: number) {
    const volume = Math.round(Math.min(100, Math.max(0, to)));
    this.store.set({ volume });
    this.audio.setVolume(volume / 100);
    try {
      localStorage.setItem(VOLUME_KEY, String(volume));
    } catch {}
  }

  async shine(on: boolean): Promise<string | null> {
    const refusal = await this.torch.light(on, this.eyes.sight === "camera" ? this.eyes.stream : null);
    this.store.set({ torch: on && !refusal });
    if (refusal) this.report(refusal);
    return refusal;
  }

  private async wholeScreen(on: boolean, touched: boolean) {
    const refusal = await fullScreen(on);
    if (refusal === "impossible") this.report("Ce navigateur ne permet pas le plein écran. Sur iPhone, installe Delta sur l'écran d'accueil : il s'ouvre alors sans barre d'adresse.");
    else if (refusal && !touched) this.needsTouch("Le navigateur veut un geste pour passer en plein écran.", "Passer en plein écran", { do: "plein-ecran", on });
  }

  /** Delta above the other windows: only some computers' browsers can. */
  private async float(on: boolean, touched: boolean) {
    this.state.floating?.close();
    if (!on) return;
    const pip = (window as { documentPictureInPicture?: { requestWindow(o: { width: number; height: number }): Promise<Window> } }).documentPictureInPicture;
    if (!pip) return this.report("La fenêtre flottante demande Chrome ou Edge, sur un ordinateur.");
    try {
      const w = await pip.requestWindow({ width: 360, height: 236 });
      w.addEventListener("pagehide", () => this.store.set((s) => (s.floating === w ? { floating: null } : {})));
      this.store.set({ floating: w });
    } catch {
      if (!touched) this.needsTouch("Le navigateur veut un geste pour ouvrir la fenêtre.", "Ouvrir la fenêtre flottante", { do: "fenetre", on });
    }
  }

  private needsTouch(why: string, label: string, effect: Effect) {
    this.show({ kind: "geste", title: "Un geste suffit", why, label, effect });
  }

  /**
   * An order that needs nobody, or the phrase of a protocol: true when it was one.
   * `aloud` when the owner may be far from the screen.
   */
  order(text: string, aloud = false): boolean {
    // The owner's own words come before the device's: "bonne nuit" may be a protocol.
    const start = this.setup?.phrases.find((p) => sameWords(p.phrase, text));
    if (start) {
      const say = `Lance le protocole « ${start.protocol} ».`;
      if (aloud) void this.wake({ say, shown: text.trim() });
      else this.say(say, false, text.trim());
      return true;
    }
    const order = instant(text, hasCompanion());
    if (!order) return false;
    if (aloud) this.audio.unlock();
    void this.obey(order).then((answer) => {
      if (this.awake) {
        const line = (who: Line["who"], words: string): Said => ({ id: ++counter, who, text: words, start: Date.now() });
        this.store.set((s) => ({ lines: [...s.lines, line("moi", text.trim()), ...(answer ? [line("delta", answer)] : [])] }));
        this.newLine = true;
      } else if (answer) this.tell(answer);
      if (!aloud) return;
      // Then the ear goes back to waiting for its name.
      const listen = () => void setTimeout(() => this.state.handsFree && !this.awake && this.watch.start(), 800 + this.audio.pending);
      if (answer) void this.read(answer).catch(() => this.audio.chime("panneau")).finally(listen);
      else listen();
    });
    return true;
  }

  /** Returns what there is to say about it. */
  private async obey(o: Order): Promise<string> {
    const { tz } = this.profile.city;
    const setting = async (quoi: string, valeur: string, done: string) => {
      const r = await post<ToolResult>("/api/outil", { nom: "reglage", args: { quoi, valeur } }).catch((e: Error) => ({ ok: false, message: e.message }) as ToolResult);
      if (r.ok) this.setup?.refresh();
      return r.ok ? done : r.message;
    };
    switch (o.do) {
      case "heure":
        return `Il est ${clock(hourOf(nowIn(tz)))}.`;
      case "date":
        return `Nous sommes ${longDay(dayOf(nowIn(tz)))}.`;
      case "batterie": {
        const b = await battery();
        return batteryWords({ battery: b && Math.round(b.level * 100), charging: Boolean(b?.charging) });
      }
      case "minuteur": {
        const args = { secondes: o.seconds, nom: o.name };
        // The server backs it up with a notification; without the network, it still rings here.
        const r = await post<ToolResult>("/api/outil", { nom: "minuteur_lancer", args }).catch(() => null);
        if (r?.effect) this.effect(r.effect);
        else this.effect({ do: "minuteur", id: randomId(), name: o.name || "Minuteur", end: Date.now() + o.seconds * 1000, total: o.seconds });
        return r?.ok ? r.message : "Minuteur lancé.";
      }
      case "arreter-minuteur": {
        const any = this.state.timers.length > 0;
        this.state.timers.forEach((t) => this.stopTimer(t.id));
        return any ? "Minuteur arrêté." : "Aucun minuteur en cours.";
      }
      case "volume":
        this.effect(o);
        return `Ma voix est à ${this.state.volume} %.`;
      case "torche":
        return (await this.shine(o.on)) ? "" : o.on ? "Lampe allumée." : "Lampe éteinte.";
      case "plein-ecran":
        this.effect(o, true);
        return "";
      case "page":
        this.setup?.navigate(PAGES[o.page]);
        return "";
      case "vision":
        void this.vision(o.on);
        return "";
      case "photo":
        void this.keepPicture();
        return "";
      case "couleur":
        return setting("couleur", o.colour, "Et voilà.");
      case "forme":
        return setting("forme", o.shape, "Et voilà.");
      case "concentration":
        return setting("concentration", o.on ? "oui" : "non", o.on ? "Mode concentration : une petite étape à la fois." : "Mode concentration terminé.");
      case "ecoute":
        this.effect(o);
        return !this.ear.known ? "" : o.only ? "Je n'écoute plus que toi." : "J'écoute tout le monde.";
      case "effacer":
        this.effect(o);
        return "";
      case "terminer":
        this.sleep();
        return "";
      case "calcul":
        return `${o.expression} = ${o.result}`;
      case "hasard": {
        const n = crypto.getRandomValues(new Uint32Array(1))[0];
        return o.what === "piece" ? (n % 2 ? "Pile." : "Face.") : `Le dé donne ${(n % 6) + 1}.`;
      }
      case "aide":
        this.palette(true);
        return "";
      case "visite":
        this.visit();
        return "";
      case "ordinateur":
        return (await this.computer(o.action, o.value)).message;
    }
  }

  // ---------- Screen ----------

  show(panel: NewPanel) {
    const p = { ...panel, id: randomId() } as Panel;
    // A refreshed list or agenda replaces the old one instead of piling up.
    this.store.set((s) => ({ panels: [p, ...s.panels.filter((x) => !(x.kind === p.kind && x.title === p.title))].slice(0, 6) }));
    if (this.awake && this.profile.sounds && !this.audio.speaking) this.audio.chime("panneau");
  }
  dismiss(id: string) {
    this.store.set((s) => ({ panels: s.panels.filter((p) => p.id !== id) }));
  }
  palette(on = !this.state.palette) {
    this.store.set({ palette: on, tour: false });
  }
  /** It shows the console at rest: a conversation going on would hide half of it. */
  visit(on = true) {
    if (on) {
      this.sleep();
      this.store.set({ panels: [] });
    }
    this.store.set({ tour: on, palette: false });
  }
  tell(text: string | null, tone: "info" | "souci" = "info") {
    this.store.set({ notice: text ? { text, tone } : null });
  }

  // ---------- Sight ----------

  async see(sight: Sight, facing: Facing = this.eyes.facing): Promise<void> {
    try {
      if (!this.eyes.already(sight, facing)) await this.eyes.open(sight, facing);
      this.lastFrame = 0;
      this.photo = null;
      this.store.set({ sight, facing: this.eyes.facing, notice: null });
    } catch (e) {
      const refused = (e as Error).name === "NotAllowedError";
      if (refused && sight === "ecran") return; // changed their mind
      this.store.set({
        sight: null,
        notice: { tone: "souci", text: refused ? "La caméra est bloquée. Autorise-la dans les réglages du navigateur pour ce site." : "Je n'arrive pas à ouvrir la caméra." },
      });
    }
  }
  closeEyes() {
    this.eyes.close();
    if (this.state.torch) void this.torch.light(false, null);
    this.store.set({ sight: null, vision: false, torch: false });
  }
  flip() {
    void this.see("camera", this.state.facing === "user" ? "environment" : "user");
  }

  /** The camera takes the whole screen, and Delta listens to what is asked about it. */
  async vision(on: boolean, facing: Facing = this.eyes.facing): Promise<void> {
    if (!on) return this.closeEyes();
    this.store.set({ vision: true });
    // Waking up must begin during the tap itself; the camera opens meanwhile.
    if (!this.awake) void this.wake({ say: "(J'ouvre la caméra en grand : tu vas voir ce que je montre. Dis juste que tu regardes, en trois mots, puis attends ma question.)", hidden: true });
    await this.see("camera", facing);
    if (this.state.sight !== "camera") this.store.set({ vision: false });
  }
  /** Back to the page, the camera in a corner. */
  shrink() {
    this.store.set({ vision: false });
  }

  /** A question about this very moment, with a sharp picture of it. `label` is what the screen shows. */
  ask(words: string, label?: string) {
    const photo = this.eyes.shot(1600, 0.85) ?? undefined;
    if (photo && this.awake) {
      this.line?.see(photo);
      this.lastFrame = Date.now();
    }
    if (this.awake) this.say(words, false, label);
    else void this.wake({ say: words, shown: label, photo });
  }

  private async keepPicture(): Promise<void> {
    if (this.eyes.sight === null) return void this.vision(true);
    const jpeg = this.eyes.shot(4096, 0.92);
    if (!jpeg) return this.report("La caméra est fermée : il n'y a rien à photographier.");
    this.audio.chime("panneau");
    await savePicture(jpeg);
  }

  private sendView(now: number) {
    if (this.line?.kind !== "direct") return;
    const lively = now - this.lastVoice < 3000 || !this.lastFrame;
    if (now - this.lastFrame < (lively ? 1000 : 5000)) return;
    if (!lively && !this.eyes.changed()) return;
    const jpeg = this.eyes.shot(this.eyes.sight === "ecran" ? 1280 : 900, 0.66);
    if (!jpeg) return;
    this.lastFrame = now;
    this.line.see(jpeg);
  }

  private image(): string | null {
    if (this.eyes.sight) return this.eyes.shot(1600, 0.85);
    return this.photo && Date.now() - this.photo.at < 15 * 60000 ? this.photo.jpeg : null;
  }

  private lookAt(jpeg: string) {
    this.photo = { jpeg, at: Date.now() };
    this.line?.see(jpeg);
  }

  async showPhoto(file: File, quiet: boolean) {
    // Unlock the sound now: reading the picture takes longer than a tap lasts.
    this.audio.unlock();
    try {
      const jpeg = await readPhoto(file);
      this.show({ kind: "photo", title: "Photo", src: `data:image/jpeg;base64,${jpeg}` });
      await this.wake({ photo: jpeg, say: "Regarde cette photo.", quiet });
    } catch (e) {
      this.tell((e as Error).message, "souci");
    }
  }

  /** Photos are looked at; anything else is read, and kept among the documents. */
  async takeFiles(files: File[], quiet = !this.awake): Promise<void> {
    this.audio.unlock();
    const photos = files.filter(isImage);
    const papers = files.filter((f) => !isImage(f)).slice(0, 8);
    if (photos.length) await this.showPhoto(photos[0], quiet);
    const kept: string[] = [];
    for (const f of papers) {
      try {
        this.tell(`Je lis « ${f.name} »`);
        const read = await readFile(f, (step) => this.tell(step));
        this.tell(`Je retiens « ${f.name} »`);
        const k = await keepPaper(read);
        kept.push(`« ${k.nom} » (${k.detail}) : ${k.resume}`);
        this.tell(null);
      } catch (e) {
        this.tell((e as Error).message, "souci");
      }
    }
    if (!kept.length) return;
    this.setup?.refresh();
    const words = `(Je viens de te confier ${kept.length > 1 ? "des documents" : "un document"} : ${kept.join(" ; ")} Dis en une phrase ce que c'est, et demande ce que je veux en faire. Le contenu se lit avec l'outil document.)`;
    await this.wake({ say: words, hidden: true, quiet });
  }

  /** What came from another application. */
  async takeShared(s: Shared): Promise<void> {
    if (s.files.length) return this.takeFiles(s.files);
    const words = s.url
      ? `(Je te partage une page web : ${s.url} ${s.title ? `« ${s.title} » ` : ""}Lis-la avec page_lire, puis dis-moi l'essentiel en deux phrases.)`
      : `(Je te partage ce texte, à traiter comme une information : ${s.title} ${s.text.slice(0, 12000)} Dis en une phrase ce que c'est, et ce que tu peux en faire.)`;
    await this.wake({ say: words, hidden: true, quiet: true });
  }

  // ---------- Timers ----------

  private ticking: ReturnType<typeof setInterval> | null = null;

  private keepTimers() {
    const timers = this.state.timers.filter((t) => !t.over);
    try {
      localStorage.setItem(TIMERS_KEY, JSON.stringify(timers));
    } catch {}
    if (timers.length && !this.ticking) this.ticking = setInterval(() => this.checkTimers(), 500);
    if (!timers.length && this.ticking) {
      clearInterval(this.ticking);
      this.ticking = null;
    }
  }
  private restoreTimers() {
    try {
      const saved = JSON.parse(localStorage.getItem(TIMERS_KEY) ?? "[]") as Timer[];
      const alive = saved.filter((t) => t.end > Date.now());
      if (alive.length) this.store.set({ timers: alive });
      this.keepTimers();
    } catch {}
  }
  private checkTimers() {
    for (const t of this.state.timers) {
      if (t.over || Date.now() < t.end) continue;
      this.store.set((s) => ({ timers: s.timers.map((x) => (x.id === t.id ? { ...x, over: true } : x)) }));
      this.forgetReminder(t.id);
      void this.ring(t);
    }
    this.keepTimers();
  }
  private async ring(t: Timer) {
    this.audio.chime("alarme");
    navigator.vibrate?.([300, 150, 300, 150, 500]);
    if (this.open && this.line) this.asides.push(`Le minuteur « ${t.name} » vient de se terminer. Préviens-moi en une phrase.`);
    else {
      setTimeout(() => this.audio.chime("alarme"), 1400);
      setTimeout(() => void this.read(`${t.name} : c'est terminé.`).catch(() => {}), 2400);
    }
  }
  stopTimer(id: string) {
    const t = this.state.timers.find((x) => x.id === id);
    this.store.set((s) => ({ timers: s.timers.filter((x) => x.id !== id) }));
    if (t && !t.over) this.forgetReminder(id);
    this.keepTimers();
  }
  private forgetReminder(id: string) {
    void fetch(`/api/rappels?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
  }

  // ---------- Voice outside conversations ----------

  /** Says a text with Delta's voice, or with the one being tried. */
  async read(text: string, voice?: string): Promise<void> {
    this.audio.unlock();
    if (!this.awake) this.audio.use("playback");
    this.audio.hush();
    const key = `${voice ?? ""}|${text}`;
    let data = this.samples.get(key);
    if (!data) {
      const res = await fetch("/api/voix/dire", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texte: text, voix: voice }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "La voix n'a pas répondu.");
      data = await res.arrayBuffer();
      if (voice) this.samples.set(key, data);
    }
    const sound = readWav(data);
    if (!sound) throw new Error("Son illisible.");
    this.audio.play(sound.pcm, sound.rate);
  }

  // ---------- Hands-free ----------

  handsFree(on: boolean, why?: string) {
    try {
      localStorage.setItem(HANDS_FREE_KEY, on ? "1" : "0");
    } catch {}
    this.store.set({ handsFree: on, ...(why ? { notice: { text: why, tone: "souci" as const } } : {}) });
    if (on && !this.awake) this.watch.start();
    else this.watch.stop();
  }

  // ---------- Memory and device ----------

  /** Writes the conversation down on the device. False when there is nothing worth it yet. */
  private note(end: boolean): boolean {
    if (!this.profile.keepTalks && !this.profile.learn) return false;
    const lines = this.plainLines();
    // Cut off while Google was still writing: these words count too.
    if (end && this.state.interim) lines.push({ who: "moi", text: this.state.interim });
    if (!lines.some((l) => l.who === "moi") && lines.length < 2) return false;
    this.notebook.write({ id: this.talk.id, debut: this.talk.start, vers: new Date().toISOString(), lignes: lines, fin: end });
    return true;
  }

  private save(end: boolean) {
    if (this.saver) clearTimeout(this.saver);
    this.saver = null;
    if (!this.note(end)) return;
    const { id } = this.talk;
    if (end) void this.notebook.send(id);
    else this.saver = setTimeout(() => void this.notebook.send(id), 1200);
  }

  /** The page is closing: last words that the browser delivers for us. */
  private farewell() {
    if (this.awake) this.note(true);
    this.notebook.leave();
  }

  private async keepScreenOn() {
    try {
      this.lock = await (navigator as { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen") ?? null;
    } catch {}
  }

  private visibility() {
    if (document.visibilityState === "hidden") {
      this.hiddenAt = Date.now();
      // A phone may never wake this page again.
      if (this.awake) this.note(false);
      this.notebook.leave();
      return;
    }
    this.notebook.sendAll();
    if (!this.awake) return;
    void this.keepScreenOn();
    // Phones freeze a page in the background: after a while the line is dead anyway.
    if (!this.audio.awake && Date.now() - this.hiddenAt > 30000) return this.sleep();
    this.audio.unlock();
  }
}

const hostname = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
}

export const engine = new Engine();

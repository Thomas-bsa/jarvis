// Lets the owner's voice through, and nobody else's. It stands between the microphone and
// Delta: a sentence is held back while its voice is being recognised, then goes through
// whole, or not at all. The owner loses no word, and hardly any time.

export interface Slice {
  pcm: Int16Array;
  /** Loudness, 0 to 1. */
  level: number;
  /** When it was heard. */
  at?: number;
}

// Durations are counted in slices of 40 ms.
const BEFORE = 10; // kept from before the first word: its start is often faint
const LOOK = 15; // speech between two looks at an unknown voice
const ENOUGH = 30; // speech needed to be sure that it is someone else
const MOST = 65; // still in doubt after this much: someone else
const END = 14; // silence that ends a sentence
const CLOSE = 30; // silence after which the way closes behind the owner
const AGAIN = 60; // speech between two checks of someone who was recognised
const SHORT = 12; // "oui": nobody can tell from so little
const LONGEST = 300; // of someone else's sentence, kept in case of a mistake
/** Someone recognised a moment ago is most likely still the one who speaks. */
const RECENT = 25000;
/** Under the threshold by more than this: surely someone else. */
const DOUBT = 0.12;
// Every look is one more chance for a stranger to be taken for the owner. In the middle of a
// sentence there is no hurry, so an early yes must be a clear one; the end decides. Measured on
// 48 strangers of a public recording: a third as many of their sentences go through, and hardly
// more of the owner's are refused.
const CLEAR = 0.12;
/** At the end of a real sentence, a voice has shown enough for a little more to be asked of it. */
const LONG = 0.04;

const SILENCE = new Int16Array(640);

export interface GateSetup {
  /** How much this speech sounds like the owner, -1 to 1. Null: it cannot tell. */
  judge(pcm: Int16Array): Promise<number | null>;
  /** What Delta hears. */
  pass(s: Slice): void;
  /** A sentence was kept from Delta: another voice, or too short to be sure. */
  refused(sentence: Slice[], why: "autre" | "court"): void;
  /** Is something waiting for a yes? Then a very short word is not enough. */
  strict(): boolean;
  threshold: number;
  now?(): number;
}

/** The noise of the room: the quietest moment of each second. */
class Room {
  private noise: number | null = null;
  private low = 1;
  private n = 0;
  /** Is somebody speaking? */
  hears(level: number): boolean {
    this.low = Math.min(this.low, level);
    if (++this.n === (this.noise === null ? 6 : 25)) {
      const low = Math.min(this.low, 0.12);
      this.noise = this.noise === null ? low : this.noise * 0.6 + low * 0.4;
      this.low = 1;
      this.n = 0;
    }
    return this.noise !== null && level > Math.max(0.035, this.noise * 2.4);
  }
}

export function joined(all: Slice[]): Int16Array {
  const out = new Int16Array(all.reduce((n, s) => n + s.pcm.length, 0));
  let at = 0;
  for (const s of all) {
    out.set(s.pcm, at);
    at += s.pcm.length;
  }
  return out;
}

/** Without its silences: they say nothing about a voice. */
export const spoken = (all: Slice[]): Int16Array => joined(all.filter((s) => s.level > 0.035));

export class Gate {
  private o: GateSetup;
  private room = new Room();
  private state: "calme" | "juge" | "ouvert" | "ferme" = "calme";
  /** Not heard by Delta yet. */
  private held: Slice[] = [];
  /** The speech to judge, without its long pauses. */
  private words: Slice[] = [];
  /** Someone else's sentence. */
  private sentence: Slice[] = [];
  private why: "autre" | "court" = "autre";
  private loud = 0; // in a row
  private fresh = 0; // since the last look
  private voiced = 0; // in the whole sentence
  private quiet = 0; // since the last word
  private misses = 0;
  private busy = false;
  private turn = 0;
  private heardAt = -Infinity;

  constructor(setup: GateSetup) {
    this.o = setup;
  }

  /** Somebody is speaking, and nobody knows yet who. */
  get deciding(): boolean {
    return this.state === "juge";
  }

  push(s: Slice): void {
    const loud = this.room.hears(s.level);
    if (this.state === "calme") {
      this.held.push(s);
      if (this.held.length > BEFORE) this.held.shift();
      this.loud = loud ? this.loud + 1 : 0;
      if (this.loud < 3) return this.hush();
      this.state = "juge";
      this.words = this.held.slice(-3);
      this.voiced = this.fresh = 3;
      this.quiet = this.misses = 0;
      return;
    }

    this.quiet = loud ? 0 : this.quiet + 1;
    if (loud) {
      this.voiced++;
      this.fresh++;
    }
    if (this.quiet < 6) this.words.push(s);

    if (this.state === "juge") {
      this.held.push(s);
      if (this.quiet >= END || this.fresh >= LOOK) void this.look(this.quiet >= END);
      return;
    }
    if (this.words.length > AGAIN) this.words.shift();
    if (this.state === "ouvert") {
      this.o.pass(s);
      if (this.quiet >= CLOSE) return this.rest();
    } else {
      this.hush();
      if (this.sentence.length < LONGEST) this.sentence.push(s);
      this.held.push(s);
      if (this.held.length > AGAIN) this.held.shift();
      if (this.quiet >= END) return this.refuse();
    }
    if (this.fresh >= AGAIN) void this.look(false);
  }

  /** The microphone has just been cut: what was being said ends here. */
  flush(): void {
    if (this.state === "juge") {
      this.quiet = END;
      void this.look(true);
    } else if (this.state === "ferme") this.refuse();
    else this.rest();
  }

  /** The owner has just proved to be there, by a touch. */
  trust(): void {
    this.heardAt = this.now();
  }

  private now = () => this.o.now?.() ?? Date.now();
  private hush = () => this.o.pass({ pcm: SILENCE, level: 0 });

  private rest() {
    this.turn++;
    this.state = "calme";
    this.held = [];
    this.words = [];
    this.sentence = [];
    this.loud = this.fresh = this.voiced = this.quiet = this.misses = 0;
  }

  private refuse() {
    const { sentence, why } = this;
    this.rest();
    this.o.refused(sentence, why);
  }

  private open() {
    this.heardAt = this.now();
    const { held } = this;
    this.held = [];
    this.sentence = [];
    this.misses = 0;
    this.state = "ouvert";
    for (const s of held) this.o.pass(s);
  }

  private async look(over: boolean): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.fresh = 0;
    const { voiced, state, turn } = this;
    const score = await this.o.judge(joined(this.words)).catch(() => null);
    this.busy = false;
    // The sentence may have ended by itself in the meantime.
    if (this.turn !== turn || this.state !== state) return;
    const { threshold } = this.o;
    const other = score !== null && score < threshold - DOUBT;

    if (state === "ouvert") {
      this.misses = other ? this.misses + 1 : 0;
      if (!other) this.heardAt = this.now();
      // Twice in a row: someone else has taken over.
      if (this.misses >= 2) {
        this.state = "ferme";
        this.why = "autre";
        this.held = [];
      }
      return;
    }
    if (state === "ferme") {
      if (score !== null && score >= threshold + CLEAR) this.open();
      return;
    }

    const brief = voiced < ENOUGH;
    const strict = brief && this.o.strict();
    const recent = this.now() - this.heardAt < RECENT;
    const last = over || voiced >= MOST;
    let wanted = threshold;
    if (!last) wanted += CLEAR;
    else if (!brief) wanted += recent ? 0 : LONG;
    else if (!strict) wanted = !recent ? threshold - 0.06 : voiced < SHORT ? -1 : threshold - 0.16;
    // A device that cannot tell must not leave its owner alone.
    if (score === null ? !strict : score >= wanted) return this.open();
    // A few more words will tell.
    if (!last && (brief || !other)) return;
    this.why = brief ? "court" : "autre";
    this.sentence = this.held;
    this.held = [];
    if (over) this.refuse();
    else this.state = "ferme";
  }
}

/** Picks one sentence out of the microphone, from its first word to a good silence. */
export class Sentence {
  private room = new Room();
  private words: Slice[] = [];
  private loud = 0;
  private voiced = 0;
  private quiet = 0;
  private done: (speech: Int16Array, seconds: number) => void;

  constructor(done: (speech: Int16Array, seconds: number) => void) {
    this.done = done;
  }

  get started(): boolean {
    return this.voiced > 0;
  }

  push(s: Slice): void {
    const loud = this.room.hears(s.level);
    if (!this.voiced) {
      this.words.push(s);
      if (this.words.length > 3) this.words.shift();
      this.loud = loud ? this.loud + 1 : 0;
      if (this.loud >= 3) this.voiced = 3;
      return;
    }
    this.quiet = loud ? 0 : this.quiet + 1;
    if (loud) this.voiced++;
    if (this.quiet < 6) this.words.push(s);
    // Time to breathe in the middle of a sentence, but not for ever.
    if (this.quiet < 26 && this.words.length < 400) return;
    const { words, voiced } = this;
    this.words = [];
    this.loud = this.voiced = this.quiet = 0;
    this.done(joined(words), voiced * 0.04);
  }
}

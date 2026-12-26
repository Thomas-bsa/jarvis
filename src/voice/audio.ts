// Delta's ears and mouth on the device: one audio context for both, which is what
// lets phones cancel the echo of Delta's own voice.

export interface Slice {
  pcm: Int16Array;
  /** Loudness, 0 to 1. */
  level: number;
}

const BANDS = 24;

export class AudioDesk {
  private ctx: AudioContext | null = null;
  private voice: GainNode | null = null;
  private meter: AnalyserNode | null = null;
  private master: GainNode | null = null;
  private loudness = 1;
  private spectrum = new Uint8Array(0);
  private queue = new Set<AudioBufferSourceNode>();
  private end = 0;
  private mic: { stream: MediaStream; nodes: AudioNode[] } | null = null;

  /** Loudness of the microphone, smoothed for the eye. */
  micLevel = 0;
  readonly bands = new Float32Array(BANDS);
  onSpeaking: (speaking: boolean) => void = () => {};

  /** Must first be called from a tap: browsers refuse to make a sound otherwise. */
  unlock(): AudioContext {
    if (!this.ctx || this.ctx.state === "closed") {
      this.ctx = new AudioContext({ latencyHint: "interactive" });
      this.meter = this.ctx.createAnalyser();
      this.meter.fftSize = 512;
      this.meter.smoothingTimeConstant = 0.72;
      this.master = new GainNode(this.ctx, { gain: this.loudness });
      this.meter.connect(this.master).connect(this.ctx.destination);
      this.spectrum = new Uint8Array(this.meter.frequencyBinCount);
      this.voice = null;
    }
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  /** Tells iPhones how the sound is used, so that the silent switch does not mute Delta. */
  use(type: "play-and-record" | "playback" | "auto") {
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = type;
  }

  get awake() {
    return this.ctx?.state === "running";
  }

  /** 0 to 1, as the ear counts: half the number sounds half as loud. */
  setVolume(v: number) {
    this.loudness = v ** 1.7;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.loudness, this.ctx.currentTime, 0.04);
  }

  // ---------- Mouth ----------

  play(pcm: Int16Array, rate: number) {
    const ctx = this.unlock();
    if (!pcm.length) return;
    if (!this.voice) {
      this.voice = ctx.createGain();
      this.voice.connect(this.meter!);
    }
    const buffer = ctx.createBuffer(1, pcm.length, rate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.voice);
    // A little reserve at the start of a sentence absorbs the hiccups of the network.
    const at = Math.max(this.end, ctx.currentTime + (this.queue.size ? 0.01 : 0.09));
    source.start(at);
    this.end = at + buffer.duration;
    if (!this.queue.size) this.onSpeaking(true);
    this.queue.add(source);
    source.onended = () => {
      source.disconnect();
      if (this.queue.delete(source) && !this.queue.size) this.onSpeaking(false);
    };
  }

  /** Milliseconds of speech still to come. */
  get pending(): number {
    return this.ctx && this.queue.size ? Math.max(0, (this.end - this.ctx.currentTime) * 1000) : 0;
  }
  get speaking() {
    return this.queue.size > 0;
  }

  /** Falls silent at once, without a click. */
  hush() {
    if (!this.ctx || !this.queue.size) return;
    const t = this.ctx.currentTime;
    this.voice?.gain.setTargetAtTime(0, t, 0.012);
    for (const s of this.queue) s.stop(t + 0.06);
    this.queue.clear();
    this.voice = null; // what comes next starts on a fresh channel
    this.end = 0;
    this.onSpeaking(false);
  }

  /** What the hologram dances to: loudness and spectrum of the voice being heard. */
  listen(): number {
    if (!this.meter || !this.queue.size) {
      for (let i = 0; i < BANDS; i++) this.bands[i] *= 0.86;
      return 0;
    }
    this.meter.getByteFrequencyData(this.spectrum);
    let total = 0;
    // Speech lives below 6 kHz: the bands widen with pitch, as they do for the ear.
    for (let i = 0; i < BANDS; i++) {
      const from = Math.floor(1 + (i / BANDS) ** 1.7 * 62);
      const to = Math.max(from + 1, Math.floor(1 + ((i + 1) / BANDS) ** 1.7 * 62));
      let sum = 0;
      for (let k = from; k < to; k++) sum += this.spectrum[k];
      const v = sum / (to - from) / 255;
      this.bands[i] = v;
      total += v;
    }
    return Math.min(1, (total / BANDS) * 1.7);
  }

  // ---------- Ears ----------

  get hearing() {
    return Boolean(this.mic);
  }

  async openMic(onSlice: (s: Slice) => void): Promise<void> {
    const ctx = this.unlock();
    this.closeMic();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    try {
      await ctx.audioWorklet.addModule("/voix/capteur.js");
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }
    const source = ctx.createMediaStreamSource(stream);
    // Remove what 16 kHz cannot carry before slowing the sound down.
    const filters = [0, 1].map(() => new BiquadFilterNode(ctx, { type: "lowpass", frequency: 7200, Q: 0.7 }));
    const tap = new AudioWorkletNode(ctx, "delta-capteur", { numberOfOutputs: 1 });
    const silence = new GainNode(ctx, { gain: 0 });
    tap.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; level: number }>) => {
      const level = Math.min(1, e.data.level * 7);
      this.micLevel = Math.max(level, this.micLevel * 0.8);
      onSlice({ pcm: new Int16Array(e.data.pcm), level });
    };
    const nodes: AudioNode[] = [source, ...filters, tap, silence];
    nodes.reduce((a, b) => a.connect(b));
    silence.connect(ctx.destination); // an unconnected processor would never run
    this.mic = { stream, nodes };
  }

  muteMic(muted: boolean) {
    this.mic?.stream.getAudioTracks().forEach((t) => (t.enabled = !muted));
    if (muted) this.micLevel = 0;
  }

  closeMic() {
    this.mic?.nodes.forEach((n) => n.disconnect());
    this.mic?.stream.getTracks().forEach((t) => t.stop());
    this.mic = null;
    this.micLevel = 0;
  }

  // ---------- Small sounds ----------

  chime(kind: "reveil" | "veille" | "panneau" | "alarme") {
    const ctx = this.unlock();
    const notes = {
      reveil: [[0, 392, 0.5], [0.09, 587.33, 0.7], [0.2, 880, 1.1]],
      veille: [[0, 587.33, 0.4], [0.12, 392, 0.8]],
      panneau: [[0, 1174.66, 0.16]],
      alarme: [[0, 880, 0.25], [0.22, 880, 0.25], [0.44, 1318.51, 0.6]],
    }[kind];
    const loud = kind === "alarme" ? 0.22 : 0.07;
    for (const [at, frequency, length] of notes) {
      const t = ctx.currentTime + 0.02 + at;
      const envelope = new GainNode(ctx, { gain: 0 });
      envelope.gain.linearRampToValueAtTime(loud, t + 0.015);
      envelope.gain.exponentialRampToValueAtTime(0.0001, t + length);
      // An alarm is not something one turns down by mistake.
      envelope.connect(kind === "alarme" ? ctx.destination : this.master!);
      for (const [ratio, mix] of [[1, 1], [2.01, 0.25]]) {
        const tone = new OscillatorNode(ctx, { frequency: frequency * ratio });
        const amount = new GainNode(ctx, { gain: mix });
        tone.connect(amount).connect(envelope);
        tone.start(t);
        tone.stop(t + length + 0.05);
      }
    }
  }
}

// ---------- Conversions ----------

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const pcmToBase64 = (pcm: Int16Array) => toBase64(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));

export function base64ToPcm(b64: string): Int16Array {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length - (s.length % 2));
  for (let i = 0; i < bytes.length; i++) bytes[i] = s.charCodeAt(i);
  return new Int16Array(bytes.buffer);
}

export function wavOf(slices: Int16Array[], rate = 16000): Uint8Array {
  const length = slices.reduce((n, s) => n + s.length, 0);
  const out = new DataView(new ArrayBuffer(44 + length * 2));
  const ascii = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, "RIFF");
  out.setUint32(4, 36 + length * 2, true);
  ascii(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, rate, true);
  out.setUint32(28, rate * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  ascii(36, "data");
  out.setUint32(40, length * 2, true);
  const samples = new Int16Array(out.buffer, 44);
  let at = 0;
  for (const s of slices) {
    samples.set(s, at);
    at += s.length;
  }
  return new Uint8Array(out.buffer);
}

/** Reads a 16-bit WAV file; null when it is something else. */
export function readWav(data: ArrayBuffer): { pcm: Int16Array; rate: number } | null {
  const view = new DataView(data);
  if (data.byteLength < 44 || view.getUint32(0) !== 0x52494646) return null;
  let rate = 24000;
  for (let at = 12; at + 8 <= data.byteLength; ) {
    const id = view.getUint32(at);
    const size = view.getUint32(at + 4, true);
    if (id === 0x666d7420) {
      rate = view.getUint32(at + 12, true);
      if (view.getUint16(at + 8, true) !== 1 || view.getUint16(at + 22, true) !== 16) return null;
    }
    if (id === 0x64617461) {
      // A size of zero means "until the end": the file was written on the fly.
      const end = Math.min(data.byteLength, at + 8 + (size || data.byteLength));
      return { pcm: new Int16Array(data.slice(at + 8, end - ((end - at) % 2))), rate };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

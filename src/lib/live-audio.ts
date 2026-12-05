// Microphone → 16 kHz PCM for Gemini Live, and Gemini's 24 kHz PCM → speaker, with instant stop when interrupted.

export type Mic = { stop(): void; setMuted(m: boolean): void };

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor("jarvis-tap", Tap);
`;

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function newAudioContext(): AudioContext {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new Ctx();
}

/**
 * Streams the microphone as base64 16-bit PCM at 16 kHz, in ~100 ms chunks.
 * `level` gets the loudness (0–1) of each chunk, to animate the orb.
 */
export async function startMic(ctx: AudioContext, onChunk: (b64: string) => void, level: (v: number) => void): Promise<Mic> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  const src = ctx.createMediaStreamSource(stream);
  const ratio = ctx.sampleRate / 16000;
  let muted = false;
  let pending: number[] = [];
  let sum = 0;

  const feed = (f: Float32Array) => {
    if (muted) return;
    // Downsample by averaging, and convert to 16-bit.
    for (let i = 0; i + ratio <= f.length + 1e-6; i += ratio) {
      let acc = 0;
      let n = 0;
      for (let j = Math.floor(i); j < Math.min(f.length, Math.floor(i + ratio)); j++, n++) acc += f[j];
      const v = n ? acc / n : 0;
      sum += v * v;
      pending.push(Math.max(-1, Math.min(1, v)));
    }
    if (pending.length >= 1600) {
      const pcm = new Int16Array(pending.length);
      for (let i = 0; i < pending.length; i++) pcm[i] = pending[i] < 0 ? pending[i] * 0x8000 : pending[i] * 0x7fff;
      level(Math.min(1, Math.sqrt(sum / pending.length) * 6));
      pending = [];
      sum = 0;
      onChunk(toBase64(new Uint8Array(pcm.buffer)));
    }
  };

  let node: AudioNode;
  try {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    await ctx.audioWorklet.addModule(url);
    const w = new AudioWorkletNode(ctx, "jarvis-tap");
    w.port.onmessage = (e) => feed(e.data as Float32Array);
    node = w;
  } catch {
    // Older Safari: the deprecated processor still works.
    const sp = ctx.createScriptProcessor(2048, 1, 1);
    sp.onaudioprocess = (e) => feed(e.inputBuffer.getChannelData(0));
    node = sp;
  }
  // Route through a silent gain so the processor runs without echoing the mic.
  const silent = ctx.createGain();
  silent.gain.value = 0;
  src.connect(node);
  node.connect(silent);
  silent.connect(ctx.destination);

  return {
    stop() {
      src.disconnect();
      node.disconnect();
      silent.disconnect();
      stream.getTracks().forEach((t) => t.stop());
    },
    setMuted(m) {
      muted = m;
      stream.getAudioTracks().forEach((t) => (t.enabled = !m));
    },
  };
}

/** Plays Jarvis's voice gaplessly; `clear()` cuts it instantly when Thomas interrupts. */
export class Player {
  private next = 0;
  private sources = new Set<AudioBufferSourceNode>();
  constructor(private ctx: AudioContext, private onPlaying: (playing: boolean) => void) {}

  play(b64: string, rate = 24000) {
    const bin = atob(b64);
    const n = bin.length >> 1;
    if (!n) return;
    const buf = this.ctx.createBuffer(1, n, rate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const v = (bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) << 16 >> 16;
      ch[i] = v / 32768;
    }
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.connect(this.ctx.destination);
    const at = Math.max(this.ctx.currentTime + 0.05, this.next);
    s.start(at);
    this.next = at + buf.duration;
    this.sources.add(s);
    this.onPlaying(true);
    s.onended = () => {
      this.sources.delete(s);
      if (!this.sources.size) this.onPlaying(false);
    };
  }

  get playing() {
    return this.sources.size > 0;
  }

  clear() {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {}
    }
    this.sources.clear();
    this.next = 0;
    this.onPlaying(false);
  }
}

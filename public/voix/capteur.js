// Runs in the audio thread: turns the microphone into 16 kHz, 16-bit sound,
// in slices of 40 ms, with the loudness of each slice.
class Capteur extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / 16000;
    this.next = 0; // position of the next output sample, in input samples
    this.last = 0;
    this.start();
  }
  start() {
    this.slice = new Int16Array(640);
    this.n = 0;
    this.sum = 0;
  }
  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;
    while (this.next < input.length) {
      const i = Math.floor(this.next);
      const before = i === 0 ? this.last : input[i - 1];
      const v = before + (input[i] - before) * (this.next - i);
      const s = Math.max(-1, Math.min(1, v));
      this.sum += s * s;
      this.slice[this.n++] = s < 0 ? s * 32768 : s * 32767;
      if (this.n === 640) {
        this.port.postMessage({ pcm: this.slice.buffer, level: Math.sqrt(this.sum / 640) }, [this.slice.buffer]);
        this.start();
      }
      this.next += this.step;
    }
    this.next -= input.length;
    this.last = input[input.length - 1];
    return true;
  }
}
registerProcessor("delta-capteur", Capteur);

import type { GestureRecognizer, ObjectDetector } from "@mediapipe/tasks-vision";
import { Shown, Steady, isNear, type Hand, type Sign, type Thing } from "@/core/signs";
import { isKept, loadModel } from "./modeles";

// Follows the hands and the thing in front of the camera, on the device: no picture leaves
// it for that. It starts only when asked, because of what it has to download.
// Later versions of this library (from 1.0) report how they are used to Google: this one
// does not, and the security policy of the pages would refuse it anyway.

/** About 16 MB the first time, engine included. */
export const watcherIsKept = () => isKept("gestes", "objets");

export interface Seen {
  hands: Hand[];
  sign: Sign | null;
  thing: Thing | null;
  /** performance.now() of the last picture, and how long it stays good. */
  at: number;
  good: number;
}

const EVERY = 80;
/** Objects move less than hands, and cost more to find. */
const THING_EVERY = 420;

export class Watcher {
  readonly seen: Seen = { hands: [], sign: null, thing: null, at: 0, good: 400 };
  private hands: GestureRecognizer | null = null;
  private things: ObjectDetector | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  async start(video: () => HTMLVideoElement | null, onShare: (share: number) => void): Promise<void> {
    const [{ GestureRecognizer, ObjectDetector }, sign, thing] = await Promise.all([
      import("@mediapipe/tasks-vision"),
      loadModel("gestes", (s) => onShare(s * 0.65)),
      loadModel("objets"),
    ]);
    if (this.closed) return;
    const files = {
      wasmLoaderPath: new URL("@mediapipe/tasks-vision/vision_wasm_internal.js", import.meta.url).toString(),
      wasmBinaryPath: new URL("@mediapipe/tasks-vision/vision_wasm_internal.wasm", import.meta.url).toString(),
    };
    // Android phones need their graphics chip for this. Elsewhere the processor is enough, and
    // more predictable: some computers only pretend to have a graphics chip.
    const android = /Android/.test(navigator.userAgent);
    const make = async <T>(build: (delegate: "GPU" | "CPU") => Promise<T>): Promise<T> => (android ? build("GPU").catch(() => build("CPU")) : build("CPU"));
    this.hands = await make((delegate) => GestureRecognizer.createFromOptions(files, { baseOptions: { modelAssetBuffer: sign.slice(), delegate }, runningMode: "VIDEO", numHands: 2 }));
    onShare(0.85);
    this.things = await make((delegate) =>
      ObjectDetector.createFromOptions(files, { baseOptions: { modelAssetBuffer: thing.slice(), delegate }, runningMode: "VIDEO", scoreThreshold: 0.5, maxResults: 4, categoryDenylist: ["person"] })
    );
    onShare(1);
    if (this.closed) return this.stop();
    this.look(video);
  }

  private look(video: () => HTMLVideoElement | null) {
    const steady = new Steady();
    const shown = new Shown();
    let last = 0;
    let thingAt = 0;
    const step = () => {
      if (this.closed) return;
      const started = performance.now();
      const v = video();
      if (v?.videoWidth && v.readyState >= 2 && !document.hidden) {
        // The engine wants times that always go up, by a whole millisecond at least.
        const now = (last = Math.max(last + 1, Math.round(started)));
        try {
          const r = this.hands!.recognizeForVideo(v, now);
          const all = r.landmarks.map((points, i): Hand => ({ points, name: r.gestures[i]?.[0]?.categoryName ?? "None", score: r.gestures[i]?.[0]?.score ?? 0 }));
          this.seen.sign = steady.push(all);
          this.seen.hands = all.filter(isNear);
          this.seen.at = performance.now();
          this.seen.good = Math.max(400, 3 * (this.seen.at - started) + 150);
          if (now - thingAt > THING_EVERY) {
            thingAt = now;
            const found = this.things!.detectForVideo(v, now).detections.flatMap((d): Thing[] => {
              const [c] = d.categories;
              const b = d.boundingBox;
              return c && b ? [{ label: c.categoryName, score: c.score, x: b.originX / v.videoWidth, y: b.originY / v.videoHeight, w: b.width / v.videoWidth, h: b.height / v.videoHeight }] : [];
            });
            this.seen.thing = shown.push(found);
          }
        } catch (e) {
          console.warn("gestures", e);
        }
      }
      // A slow device gets time to breathe between two pictures.
      this.timer = setTimeout(step, Math.max(EVERY / 2, EVERY - (performance.now() - started)));
    };
    step();
  }

  stop() {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.hands?.close();
    this.things?.close();
    this.hands = this.things = null;
  }
}

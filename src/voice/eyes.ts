import type { Facing } from "@/core/types";
import { isPhone } from "./appareil";
import { toBase64 } from "./audio";

// What Delta sees: the camera, a shared screen, or a photo.

export type Sight = "camera" | "ecran";
export type { Facing };

const camera = (facing: "user" | "environment", wide: boolean) =>
  navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: wide ? 1920 : 1280 }, height: { ideal: wide ? 1080 : 720 } }, audio: false });

export class Eyes {
  stream: MediaStream | null = null;
  /** The camera on the other side, when both are open. */
  second: MediaStream | null = null;
  sight: Sight | null = null;
  facing: Facing = "environment";
  /** The video element on screen: what Delta sees is always shown to its owner. */
  private video: HTMLVideoElement | null = null;
  private inset: HTMLVideoElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private last: Uint8ClampedArray | null = null;

  /** Called when the owner stops the sharing from the browser itself. */
  onEnded: () => void = () => {};

  /** A computer has one camera, and it looks at its owner. */
  private side = (sight: Sight, wanted: Facing): Facing => (sight === "camera" && !isPhone() ? "user" : wanted);

  /** Is this already what Delta sees? */
  already(sight: Sight, wanted: Facing): boolean {
    return this.sight === sight && sight === "camera" && this.facing === this.side(sight, wanted) && this.stream?.getVideoTracks()[0]?.readyState === "live";
  }

  async open(sight: Sight, wanted: Facing = this.facing): Promise<void> {
    const facing = this.side(sight, wanted);
    // Phones lend one camera at a time: the old one must go first, or the new one fails.
    if (sight === "camera" && this.sight === "camera") this.close();
    const back = facing === "user" ? "user" : "environment";
    const stream = sight === "ecran" ? await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false }) : await camera(back, facing !== "both");
    // Few devices can open both sides at once: without the second one, the first is enough.
    const second = sight === "camera" && facing === "both" ? await camera("user", false).catch(() => null) : null;
    // Some phones pretend, and cut the first one.
    const alive = stream.getVideoTracks()[0]?.readyState === "live" && !stream.getVideoTracks()[0].muted;
    this.close();
    if (second && !alive) {
      second.getTracks().forEach((t) => t.stop());
      stream.getTracks().forEach((t) => t.stop());
      return this.open(sight, "environment");
    }
    this.stream = stream;
    this.second = second;
    this.sight = sight;
    this.facing = facing === "both" && !second ? "environment" : facing;
    // The screen already has a place for it.
    this.attach(this.video, this.inset);
    stream.getVideoTracks()[0]?.addEventListener("ended", () => {
      if (this.stream !== stream) return;
      this.close();
      this.onEnded();
    });
  }

  close() {
    for (const s of [this.stream, this.second]) s?.getTracks().forEach((t) => t.stop());
    this.stream = this.second = null;
    this.sight = null;
    this.last = null;
    for (const v of [this.video, this.inset]) if (v) v.srcObject = null;
  }

  attach(video: HTMLVideoElement | null, inset: HTMLVideoElement | null = null) {
    this.video = video;
    this.inset = inset;
    for (const [v, s] of [[video, this.stream], [inset, this.second]] as const) {
      if (!v || v.srcObject === s) continue;
      v.srcObject = s;
      void v.play().catch(() => {});
    }
  }

  private draw(width: number, height: number): CanvasRenderingContext2D | null {
    if (!this.video) return null;
    this.canvas ??= document.createElement("canvas");
    const other = width > 100 && this.second && this.inset && this.inset.readyState >= 2 ? this.inset : null;
    const side = other ? Math.round((height * other.videoWidth) / other.videoHeight) : 0;
    this.canvas.width = width + side;
    this.canvas.height = height;
    const c = this.canvas.getContext("2d", { willReadFrequently: width < 100 });
    c?.drawImage(this.video, 0, 0, width, height);
    // Both sides in one picture, the owner on the right.
    if (other) c?.drawImage(other, width, 0, side, height);
    return c;
  }

  get ready() {
    return Boolean(this.stream && this.video && this.video.readyState >= 2 && this.video.videoWidth);
  }

  /** The current view as a base64 JPEG. */
  shot(side: number, quality: number): string | null {
    if (!this.ready) return null;
    const { videoWidth: w, videoHeight: h } = this.video!;
    const k = Math.min(1, side / Math.max(w, h));
    if (!this.draw(Math.round(w * k), Math.round(h * k))) return null;
    return this.canvas!.toDataURL("image/jpeg", quality).split(",")[1] || null;
  }

  /** Has the scene changed since the last time this was asked? */
  changed(): boolean {
    if (!this.ready) return false;
    const data = this.draw(32, 18)?.getImageData(0, 0, 32, 18).data;
    if (!data) return false;
    const before = this.last;
    this.last = data;
    if (!before) return true;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += Math.abs(data[i + 1] - before[i + 1]);
    return sum / (data.length / 4) > 5;
  }
}

/** A photo from the library, light enough to travel. */
export async function readPhoto(file: File, side = 1600): Promise<string> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!image) throw new Error("Cette image ne s'ouvre pas.");
  const k = Math.min(1, side / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * k);
  canvas.height = Math.round(image.height * k);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
  if (!blob) throw new Error("Cette image ne s'ouvre pas.");
  return toBase64(new Uint8Array(await blob.arrayBuffer()));
}

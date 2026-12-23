import { toBase64 } from "./audio";

// What Delta sees: the camera, a shared screen, or a photo.

export type Sight = "camera" | "ecran";
export type Facing = "user" | "environment";

export class Eyes {
  stream: MediaStream | null = null;
  sight: Sight | null = null;
  facing: Facing = "environment";
  /** The video element on screen: what Delta sees is always shown to its owner. */
  private video: HTMLVideoElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private last: Uint8ClampedArray | null = null;

  /** Called when the owner stops the sharing from the browser itself. */
  onEnded: () => void = () => {};

  async open(sight: Sight, facing: Facing = this.facing): Promise<void> {
    const stream =
      sight === "ecran"
        ? await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false })
        : await navigator.mediaDevices.getUserMedia({
            video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
            audio: false,
          });
    this.close();
    this.stream = stream;
    this.sight = sight;
    this.facing = facing;
    stream.getVideoTracks()[0]?.addEventListener("ended", () => {
      if (this.stream !== stream) return;
      this.close();
      this.onEnded();
    });
  }

  close() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.sight = null;
    this.last = null;
    if (this.video) this.video.srcObject = null;
  }

  attach(video: HTMLVideoElement | null) {
    this.video = video;
    if (video && video.srcObject !== this.stream) {
      video.srcObject = this.stream;
      void video.play().catch(() => {});
    }
  }

  private draw(width: number, height: number): CanvasRenderingContext2D | null {
    if (!this.video) return null;
    this.canvas ??= document.createElement("canvas");
    this.canvas.width = width;
    this.canvas.height = height;
    const c = this.canvas.getContext("2d", { willReadFrequently: width < 100 });
    c?.drawImage(this.video, 0, 0, width, height);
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

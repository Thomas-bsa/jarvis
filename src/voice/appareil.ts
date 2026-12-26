import type { DeviceState } from "@/core/types";

// What a web page may know and do about the device it runs on. Browsers differ a lot:
// each function says plainly what is missing, for Delta to repeat it.

const agent = () => (typeof navigator === "undefined" ? "" : navigator.userAgent);
/** Recent iPads present themselves as Macs, but have fingers. */
export const isApple = () => /iPhone|iPad|iPod/.test(agent()) || (/Macintosh/.test(agent()) && navigator.maxTouchPoints > 1);
export const isPhone = () => isApple() || /Android/.test(agent());

interface Battery {
  level: number;
  charging: boolean;
}

export async function battery(): Promise<Battery | null> {
  const ask = (navigator as { getBattery?: () => Promise<Battery> }).getBattery;
  if (!ask) return null;
  // Some browsers never answer.
  return Promise.race([ask.call(navigator).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 400))]);
}

export async function deviceState(volume: number, torch: boolean): Promise<DeviceState> {
  const b = await battery();
  return { battery: b ? Math.round(b.level * 100) : null, charging: b?.charging ?? false, volume, torch, phone: isPhone() };
}

export const batteryWords = (d: Pick<DeviceState, "battery" | "charging">): string =>
  d.battery === null ? "Ce navigateur ne dit pas combien il reste de batterie." : `Il reste ${d.battery} % de batterie${d.charging ? ", et l'appareil se recharge" : ""}.`;

// ---------- Torch ----------

type WithTorch = MediaTrackCapabilities & { torch?: boolean };
const canShine = (t: MediaStreamTrack | undefined) => Boolean((t?.getCapabilities?.() as WithTorch | undefined)?.torch);

export class Torch {
  /** Opened only for the light, when Delta is not looking. */
  private own: MediaStream | null = null;
  private lit: MediaStreamTrack | null = null;

  get on() {
    return Boolean(this.lit && this.lit.readyState === "live");
  }

  /** `seeing` is the camera already open, if any. Says why when it cannot. */
  async light(on: boolean, seeing: MediaStream | null): Promise<string | null> {
    if (!on) {
      await this.set(this.lit, false).catch(() => {});
      this.drop();
      return null;
    }
    const missing = "Cet appareil ne laisse pas une page web allumer sa lampe. Sur iPhone, elle s'allume depuis le centre de contrôle.";
    let track = seeing?.getVideoTracks().find(canShine);
    if (!track) {
      if (seeing) return "La lampe est de l'autre côté : retourne d'abord la caméra.";
      if (!isPhone()) return "Je n'ai pas trouvé de lampe sur cet appareil.";
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).catch(() => null);
      if (!stream) return "La lampe passe par la caméra, et la caméra est bloquée pour ce site.";
      // Some phones need a moment before they know what their camera can do.
      for (let i = 0; i < 6 && !canShine(stream.getVideoTracks()[0]); i++) await new Promise((ok) => setTimeout(ok, 120));
      track = stream.getVideoTracks()[0];
      if (!canShine(track)) {
        stream.getTracks().forEach((t) => t.stop());
        return missing;
      }
      this.own = stream;
    }
    try {
      await this.set(track, true);
      this.lit = track;
      return null;
    } catch {
      this.drop();
      return missing;
    }
  }

  private set = async (track: MediaStreamTrack | null | undefined, torch: boolean) => track?.applyConstraints({ advanced: [{ torch } as MediaTrackConstraintSet] });

  private drop() {
    this.own?.getTracks().forEach((t) => t.stop());
    this.own = null;
    this.lit = null;
  }
}

// ---------- Screen ----------

/** A small window above the others: Chrome and Edge, on a computer. */
export const canFloat = () => typeof window !== "undefined" && "documentPictureInPicture" in window && !isPhone();

/** Why it did not work: the browser wants a finger, or cannot do it at all. */
export type Refusal = "doigt" | "impossible";

export async function fullScreen(on: boolean): Promise<Refusal | null> {
  const page = document.documentElement;
  if (!on) {
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    return null;
  }
  if (!page.requestFullscreen || document.fullscreenEnabled === false) return "impossible";
  return page.requestFullscreen({ navigationUI: "hide" }).then(
    () => null,
    () => "doigt" as const
  );
}

/** Saves a picture among the downloads, or hands it to the phone's own sheet. */
export async function savePicture(jpeg: string): Promise<void> {
  const bytes = Uint8Array.from(atob(jpeg), (c) => c.charCodeAt(0));
  const name = `delta-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.jpg`;
  const file = new File([bytes], name, { type: "image/jpeg" });
  // On an iPhone, only this sheet leads to the photo library.
  if (isApple() && navigator.canShare?.({ files: [file] })) {
    const shared = await navigator.share({ files: [file] }).then(
      () => true,
      (e: Error) => e.name === "AbortError"
    );
    if (shared) return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}

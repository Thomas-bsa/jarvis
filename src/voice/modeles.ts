import { MODELS, MODEL_STORE, partsOf, type ModelName } from "@/core/models";

// Fetches a small model once, checks it, and keeps it on the device.

const key = (name: ModelName) => `/modeles/${name}-${MODELS[name].sha256.slice(0, 12)}`;
const open = () => (typeof caches === "undefined" ? Promise.resolve(null) : caches.open(MODEL_STORE).catch(() => null));

export async function isKept(...names: ModelName[]): Promise<boolean> {
  const store = await open();
  const found = await Promise.all(names.map((n) => store?.match(key(n))));
  return found.every(Boolean);
}

/** `onShare` goes from 0 to 1 while it downloads. */
export async function loadModel(name: ModelName, onShare: (share: number) => void = () => {}): Promise<Uint8Array<ArrayBuffer>> {
  const { bytes, sha256 } = MODELS[name];
  const store = await open();
  const kept = await store?.match(key(name)).catch(() => undefined);
  if (kept) {
    const data = new Uint8Array(await kept.arrayBuffer());
    if (data.length === bytes) return data;
  }
  const data = new Uint8Array(bytes);
  let at = 0;
  for (let part = 0; part < partsOf(MODELS[name]); part++) {
    const res = await fetch(`/api/modeles/${name}?part=${part}`).catch(() => null);
    if (!res?.ok) throw new Error(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Le téléchargement s'est interrompu. Vérifie ta connexion.");
    const piece = new Uint8Array(await res.arrayBuffer());
    if (at + piece.length > bytes) break;
    data.set(piece, at);
    at += piece.length;
    onShare(at / bytes);
  }
  const print = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), (b) => b.toString(16).padStart(2, "0")).join("");
  if (at !== bytes || print !== sha256) throw new Error("Le téléchargement est arrivé abîmé. Réessaie.");
  // A device short of space simply downloads it again next time.
  await store?.put(key(name), new Response(data, { headers: { "Content-Type": "application/octet-stream" } })).catch(() => {});
  return data;
}

export async function forgetModels(): Promise<void> {
  if (typeof caches !== "undefined") await caches.delete(MODEL_STORE).catch(() => {});
}

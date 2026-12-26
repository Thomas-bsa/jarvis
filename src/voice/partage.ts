// What another application has shared with Delta waits in the browser's cache, where the
// service worker (public/sw.js) has put it.

export interface Shared {
  title: string;
  text: string;
  url: string;
  files: File[];
}

const CACHE = "delta-partage";

let taken: Promise<Shared | null> | null = null;
/** Taken once: the same page may ask twice. */
export const takeShared = () => (taken ??= take().catch(() => null));

async function take(): Promise<Shared | null> {
  if (typeof caches === "undefined") return null;
  const cache = await caches.open(CACHE);
  const words = await cache.match("/partage/mots");
  if (!words) return null;
  const { titre, texte, lien, fichiers } = (await words.json()) as { titre: string; texte: string; lien: string; fichiers: { name: string; type: string }[] };
  const files: File[] = [];
  for (const [i, f] of fichiers.entries()) {
    const kept = await cache.match(`/partage/fichier-${i}`);
    if (kept) files.push(new File([await kept.blob()], f.name, { type: f.type }));
  }
  await caches.delete(CACHE);
  // Many applications put the address in the text.
  const url = lien || (/https?:\/\/\S+/.exec(texte)?.[0] ?? "");
  return { title: titre, text: texte === url ? "" : texte, url, files };
}

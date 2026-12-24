/** Lower case, no accents, no punctuation: what "à peu près pareil" means here. */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const SMALL = new Set("a au aux d de des du en et l la le les ma mes mon pour sur un une the".split(" "));
const words = (s: string) => {
  const all = fold(s).split(" ").filter(Boolean);
  const strong = all.filter((w) => !SMALL.has(w));
  return strong.length ? strong : all;
};
const near = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/** 0 to 1: how well `text` answers to `wanted`. */
export function likeness(wanted: string, text: string): number {
  const w = fold(wanted);
  const t = fold(text);
  if (!w || !t) return 0;
  if (w === t) return 1;
  const ww = words(wanted);
  const tw = words(text);
  const hit = ww.filter((x) => tw.some((y) => near(x, y))).length;
  const covered = hit / ww.length;
  const precise = tw.filter((y) => ww.some((x) => near(x, y))).length / tw.length;
  return covered * 0.75 + precise * 0.2;
}

/** The item that a spoken name refers to, or null when nothing is close enough. */
export function find<T>(items: T[], wanted: string, name: (x: T) => string, floor = 0.45): T | null {
  let best: T | null = null;
  let score = floor;
  for (const item of items) {
    const s = likeness(wanted, name(item));
    if (s > score) [best, score] = [item, s];
  }
  return best;
}

export function clip(s: string, max: number): string {
  const t = s.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, "")}…`;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", laquo: "«", raquo: "»", hellip: "…", rsquo: "’", eacute: "é", egrave: "è", agrave: "à" };
export const entities = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, dec, hex, name) =>
    dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[name] ?? all)
  );

/** Readable lines out of a little HTML, as in the notes of Google Agenda. */
export const plain = (html: string) =>
  entities(
    html
      .replace(/<br\s*\/?>|<\/(?:p|div|li|ul|ol|h\d)>/gi, "\n")
      .replace(/<li\b[^>]*>/gi, "- ")
      .replace(/<\/?[a-z][^>]*>/gi, "")
  )
    .replace(/[\u00a0 \t]+$/gm, "")
    .replace(/\u00a0/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Text as it should be said aloud: no Markdown, no links, no symbols. */
export function speakable(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\$\$?[^$]*\$\$?/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/^#+\s*(.+)$/gm, "$1.")
    .replace(/[*_`>#|]/g, "")
    .replace(/\s*\n+\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Pieces short enough to start talking quickly, cut where one would breathe. */
export function breaths(text: string, max = 260): string[] {
  const out: string[] = [];
  for (const sentence of text.match(/[^.!?…]+(?:[.!?…]+["»)\s]*|$)/g) ?? [text]) {
    const s = sentence.trim();
    if (!s) continue;
    const last = out[out.length - 1];
    // Keep the very first piece short: that is the wait before the voice starts.
    if (last && out.length > 1 && last.length + s.length < max) out[out.length - 1] = `${last} ${s}`;
    else out.push(s);
  }
  return out;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${Math.abs(n) >= 2 ? many : one}`;
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const list = (items: string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")} et ${items[items.length - 1]}` : (items[0] ?? "");

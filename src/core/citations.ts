import type { Source } from "./types";

// Where an answer comes from: numbers in the text, links under it.

interface Support {
  segment?: { startIndex?: number; endIndex?: number };
  groundingChunkIndices?: number[];
}

/** Google counts in bytes, not in letters. Puts "[1]" after each sentence that has a source. */
export function withNumbers(text: string, supports: Support[], numberOf: (chunk: number) => number | null): string {
  const bytes = new TextEncoder().encode(text);
  const at = new Map<number, Set<number>>();
  for (const s of supports) {
    const end = s.segment?.endIndex;
    if (end === undefined || end < 0 || end > bytes.length) continue;
    for (const chunk of s.groundingChunkIndices ?? []) {
      const n = numberOf(chunk);
      if (n) at.set(end, (at.get(end) ?? new Set()).add(n));
    }
  }
  const read = new TextDecoder();
  let out = "";
  let from = 0;
  for (const [end, numbers] of [...at].sort((a, b) => a[0] - b[0])) {
    out += read.decode(bytes.subarray(from, end)) + [...numbers].sort((a, b) => a - b).slice(0, 3).map((n) => ` [${n}]`).join("");
    from = end;
  }
  return out + read.decode(bytes.subarray(from));
}

/** Keeps the sources that are really quoted, and counts them again from 1. */
export function onlyCited(markdown: string, sources: Source[]): { markdown: string; sources: Source[] } {
  const order: number[] = [];
  const text = markdown.replace(/\[(\d{1,3}(?:\s*[,;]\s*\d{1,3})*)\](?!\()/g, (_, list: string) =>
    list
      .split(/\s*[,;]\s*/)
      .map(Number)
      .filter((n) => sources[n - 1])
      .map((n) => {
        if (!order.includes(n)) order.push(n);
        return `[${order.indexOf(n) + 1}]`;
      })
      .join(" ")
  );
  return { markdown: text.replace(/ +([.,;:!?])/g, (all, p: string) => (/[;:!?]/.test(p) ? all : p)), sources: order.map((n) => sources[n - 1]) };
}

/** "[2]" becomes a link to the second source. */
export const linked = (markdown: string, sources: Source[]) =>
  markdown.replace(/\[(\d{1,3})\](?!\()/g, (all, n: string) => (sources[Number(n) - 1] ? `[[${n}]](${sources[Number(n) - 1].url})` : all));

export const unnumbered = (markdown: string) => markdown.replace(/\s*\[\d{1,3}\](?!\()/g, "");

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

import { stems } from "./recall";
import { fold } from "./text";

// In a long document, the parts that speak of what is asked. Pages are marked "[page 12]",
// alone on their line, so that an answer can say where it was found.

interface Piece {
  at: number;
  mark: string;
  text: string;
}

const MARK = /^\[page \d+\]$|^## (?:Feuille|Diapositive) .*$/;

/** Pieces of about `size` characters, that never cross a page. */
export function cut(text: string, size = 1400): Piece[] {
  const out: Piece[] = [];
  let mark = "";
  let now = "";
  const push = () => {
    if (now.trim()) out.push({ at: out.length, mark, text: now.trim() });
    now = "";
  };
  for (const line of text.split("\n")) {
    if (MARK.test(line)) {
      push();
      mark = line;
      continue;
    }
    if (now.length + line.length > size && now.length > size * 0.4) push();
    // One endless line, as in some exports.
    let rest = line;
    while (rest.length > size * 1.5) {
      now += rest.slice(0, size);
      push();
      rest = rest.slice(size);
    }
    now += `${rest}\n`;
  }
  push();
  return out;
}

/** The whole text when it fits in `room`; otherwise its beginning and the best pieces, in order. */
export function extracts(text: string, question: string, room: number): string {
  if (text.length <= room) return text;
  const pieces = cut(text);
  const keys = stems(question);
  const folded = pieces.map((p) => ` ${fold(p.text)}`);
  const weights = keys.map((k) => Math.log(1 + pieces.length / Math.max(1, folded.filter((f) => f.includes(` ${k}`)).length)));
  const score = folded.map((f, i) => {
    const own = keys.reduce((n, k, j) => {
      const times = f.split(` ${k}`).length - 1;
      return n + (times ? weights[j] * (1 + Math.log(times) * 0.3) : 0);
    }, 0);
    // The beginning says what the document is.
    return own + (i < 2 ? 0.5 : 0);
  });
  const kept = new Set<number>();
  let left = room;
  const take = (i: number) => {
    if (i < 0 || i >= pieces.length || kept.has(i)) return;
    const cost = pieces[i].text.length + pieces[i].mark.length + 10;
    if (cost > left) return;
    left -= cost;
    kept.add(i);
  };
  take(0);
  for (const i of pieces.map((_, n) => n).sort((a, b) => score[b] - score[a] || a - b)) {
    if (left < 200) break;
    if (score[i] <= 0) {
      // Nothing more to find: regular samples of the rest.
      const step = Math.max(1, Math.floor(pieces.length / 12));
      for (let j = 0; j < pieces.length; j += step) take(j);
      break;
    }
    take(i);
    if (score[i] > 1) {
      take(i + 1);
      take(i - 1);
    }
  }
  let mark = "";
  let last = -1;
  const out: string[] = [];
  for (const i of [...kept].sort((a, b) => a - b)) {
    if (last >= 0 && i !== last + 1) out.push("(…)");
    if (pieces[i].mark !== mark) out.push((mark = pieces[i].mark));
    out.push(pieces[i].text);
    last = i;
  }
  if (last < pieces.length - 1) out.push("(…)");
  return out.join("\n");
}

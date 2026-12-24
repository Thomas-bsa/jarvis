import { clip, fold } from "./text";
import type { Line } from "./types";

// Finding one's way in past conversations. No database here, only words.

/**
 * A conversation in its own words, within `room` characters. When it is too long, the end
 * stays whole and the beginning keeps, in short, what the owner said.
 */
export function retell(lines: Line[], name: string, room: number): string {
  const say = (l: Line, max: number) => `${l.who === "moi" ? name : "Toi"} : ${clip(l.text.replace(/\s+/g, " "), max)}`;
  const whole = lines.filter((l) => l.text.trim()).map((l) => ({ l, text: say(l, l.who === "moi" ? 700 : 450) }));
  if (whole.reduce((n, x) => n + x.text.length + 1, 0) <= room) return whole.map((x) => x.text).join("\n");

  const end: string[] = [];
  let left = room * 0.72;
  let i = whole.length;
  while (i > 0 && (left -= whole[i - 1].text.length + 1) >= 0) end.unshift(whole[--i].text);
  if (!end.length && i > 0) end.push(say(whole[--i].l, Math.floor(room * 0.7)));

  const start: string[] = [];
  left = room * 0.26;
  for (const { l } of whole.slice(0, i)) {
    if (l.who !== "moi") continue;
    const text = say(l, 90);
    if ((left -= text.length + 1) < 0) break;
    start.push(text);
  }
  return [...start, "(…)", ...end].join("\n");
}

/** Words that say nothing about what is being looked for. */
const EMPTY = new Set(
  (
    "a ai aie aient ais ait alors apres as au aucun aussi autre aux avait avais avant avec avez avoir avons c ca car ce ceci cela celle celui ces cet cette ceux chez ci comme comment combien d dans de deja delta depuis des deux dire dis disait dit dites donc dont du elle elles en encore entre es est et etaient etait etais ete etes etre eu eux fait faire fais faut fois il ils j je jamais juste l la le les leur leurs lui m ma mais me meme mes moi moins mon n ne ni non nos notre nous on ont ou oui par parle parler parles pas pendant peu peut peux plus pour pourquoi pouvais pres puis qu quand que quel quelle quelles quels qui quoi rappelle rappelles rappeler redis rien s sa sais sait sans savoir se sera ses si sien soi son sont souviens souvenir sous sur t ta te tel tes toi ton toujours tous tout toute toutes tres trop tu un une va vais vas vers veut veux voici voila vos votre vous vrai y"
  ).split(" ")
);

const ENDINGS = /(?:issements?|ements?|ations?|aient|antes?|ants?|ions|iez|ees?|ent|ais|ait|ons|ez|er|es|e|s|x)$/;

/** The part of a word that does not move: "habitait", "habité" and "habites" all give "habit". */
function stem(word: string): string {
  const cut = word.replace(ENDINGS, "");
  return cut.length >= 4 ? cut : word;
}

/** What to look for in a question: "Comment s'appelle le frère de Lina ?" gives appell, frer, lina. */
export function stems(question: string): string[] {
  const words = fold(question).split(" ").filter((w) => w.length > 1 || /\d/.test(w));
  const strong = words.filter((w) => !EMPTY.has(w));
  return [...new Set(strong.map(stem))].slice(0, 12);
}

export interface Passage {
  /** Place of the conversation in the list, then the lines to read. */
  talk: number;
  from: number;
  to: number;
  /** 1 when everything looked for is there. */
  score: number;
}

/**
 * The passages that answer best, in conversations given newest first. A question and its
 * answer rarely share their words, so the neighbouring lines count too.
 */
export function passages(question: string, talks: { lines: Line[] }[], max = 6): Passage[] {
  const keys = stems(question);
  if (!keys.length) return [];
  const folded = talks.map((t) => t.lines.map((l) => ` ${fold(l.text)}`));
  // A word found everywhere says less than a rare one.
  const weights = keys.map((k) => {
    const n = folded.filter((lines) => lines.some((x) => x.includes(` ${k}`))).length;
    return 0.4 + Math.log(1 + talks.length / Math.max(1, n));
  });
  const total = weights.reduce((a, b) => a + b, 0);
  const found: Passage[] = [];

  folded.forEach((lines, talk) => {
    const hits = lines.map((x) => keys.map((k) => x.includes(` ${k}`)));
    const scored = hits.map((own, i) => {
      if (!own.some(Boolean)) return 0;
      const beside = (j: number) => keys.map((_, k) => Boolean(hits[j]?.[k]) && !own[k]);
      const [before, after] = [beside(i - 1), beside(i + 1)];
      const sum = keys.reduce((n, _, k) => n + weights[k] * (own[k] ? 1 : before[k] || after[k] ? 0.7 : 0), 0);
      return sum / total + (talks[talk].lines[i].who === "moi" ? 0.02 : 0);
    });
    const taken: number[] = [];
    for (const i of scored.map((_, n) => n).sort((a, b) => scored[b] - scored[a])) {
      if (scored[i] <= 0.3 || taken.length === 2) break;
      if (taken.some((j) => Math.abs(i - j) < 4)) continue;
      taken.push(i);
      found.push({ talk, from: Math.max(0, i - 1), to: Math.min(lines.length - 1, i + 2), score: scored[i] });
    }
  });
  return found.sort((a, b) => b.score - a.score || a.talk - b.talk).slice(0, max);
}

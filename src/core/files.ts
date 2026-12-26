import { readOffice } from "./office";
import { readable } from "./readable";
import type { Paper } from "./types";

// What a file says, whatever its format. PDF files need more than this: see who calls.

/** Old files are not always in UTF-8. */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

const rtf = (s: string) =>
  s
    .replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|pict|\*)[\s\S]*?\}\s*(?:\}|(?=\{|\\))/g, "")
    .replace(/\\'([0-9a-f]{2})/gi, (_, h: string) => new TextDecoder("windows-1252").decode(new Uint8Array([parseInt(h, 16)])))
    .replace(/\\u(-?\d+)\??/g, (_, n: string) => String.fromCharCode((Number(n) + 65536) % 65536))
    .replace(/\\(?:par|line|row)\b ?/g, "\n")
    .replace(/\\(?:tab|cell)\b ?/g, " | ")
    .replace(/\\[a-z]+-?\d* ?|[{}]/gi, "")
    .trim();

export const isPdf = (head: Uint8Array) => String.fromCharCode(...head.subarray(0, 5)) === "%PDF-";

type Words = Pick<Paper, "kind" | "pages" | "text">;

/** The words of a file that is not a PDF, or a sentence that says why not. */
export async function readWords(name: string, type: string, bytes: Uint8Array<ArrayBuffer>): Promise<Words> {
  const magic = String.fromCharCode(...bytes.subarray(0, 8));
  if (magic.startsWith("PK")) {
    const r = await readOffice(bytes.slice().buffer);
    if (!r) throw new Error(`Je ne sais pas lire « ${name} ». Exporte-le en PDF.`);
    return r;
  }
  if (magic.startsWith("\xd0\xcf\x11\xe0")) throw new Error(`« ${name} » est dans un ancien format. Enregistre-le en PDF ou en ${/xls/i.test(name) ? ".xlsx" : /ppt/i.test(name) ? ".pptx" : ".docx"}.`);
  if (magic.includes("\0") && !/^text\//.test(type)) throw new Error(`Je ne sais pas lire « ${name} ».`);
  const text = decode(bytes);
  if (magic.startsWith("{\\rtf")) return { kind: "texte", pages: 0, text: rtf(text) };
  if (/\.html?$/i.test(name) || /html/.test(type)) return { kind: "page", pages: 0, text: readable(text, 900_000).text };
  return { kind: /\.[ct]sv$/i.test(name) ? "tableur" : "texte", pages: 0, text };
}

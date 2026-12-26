import { readOffice } from "@/core/office";
import { readable } from "@/core/readable";
import type { Paper } from "@/core/types";
import { toBase64 } from "./audio";
import { post } from "./line";

// Files are read here, on the device: only their words travel. A scan has no words of its
// own, so its pages are shown to Gemini.

export const ACCEPTED =
  "image/*,application/pdf,.pdf,.docx,.xlsx,.pptx,.odt,.ods,.odp,.txt,.md,.csv,.tsv,.json,.html,.htm,.xml,.log,.rtf,.srt,.vtt,.ics,.yaml,.yml";

const LARGEST = 80_000_000;
/** What a hosted server accepts in one go. */
const TRAVELS = 4_000_000;
const MOST_SCANNED = 40;

export interface Read {
  name: string;
  kind: Paper["kind"];
  pages: number;
  text: string;
}
export type Step = (words: string) => void;

export const isImage = (f: File) => f.type.startsWith("image/") && !/svg/.test(f.type);

async function readScan(body: Blob | { images: string[]; premiere: number }): Promise<string> {
  if (!(body instanceof Blob)) return (await post<{ texte: string }>("/api/documents/lire", body)).texte;
  const res = await fetch("/api/documents/lire", { method: "POST", headers: { "Content-Type": "application/pdf" }, body }).catch(() => null);
  const data = (await res?.json().catch(() => null)) as { texte?: string; error?: string } | null;
  if (!res?.ok || !data?.texte) throw new Error(data?.error ?? "La lecture du document n'a pas abouti.");
  return data.texte;
}

async function readPdf(file: File, step: Step): Promise<Read> {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const job = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useWasm: false, verbosity: 0 } as Parameters<typeof pdf.getDocument>[0]);
  const doc = await job.promise.catch((e: Error) => {
    throw new Error(e.name === "PasswordException" ? "Ce PDF est protégé par un mot de passe." : "Ce PDF est abîmé.");
  });
  try {
    const out: string[] = [];
    let letters = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      if (n % 10 === 0) step(`Je lis la page ${n} sur ${doc.numPages}`);
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      let text = "";
      for (const i of items) if ("str" in i) text += i.str + (i.hasEOL ? "\n" : "");
      text = text.replace(/[ \t]+/g, " ").replace(/-\n(?=\p{Ll})/gu, "").trim();
      letters += text.length;
      out.push(`[page ${n}]\n${text}`);
      page.cleanup();
    }
    const read: Read = { name: file.name, kind: "pdf", pages: doc.numPages, text: out.join("\n") };
    if (letters / doc.numPages > 40) return read;

    // Pictures of pages.
    step("C'est un document numérisé : je le déchiffre");
    if (file.size < TRAVELS && doc.numPages <= MOST_SCANNED) return { ...read, text: await readScan(file.slice(0, file.size, "application/pdf")) };
    const seen: string[] = [];
    const last = Math.min(doc.numPages, MOST_SCANNED);
    for (let first = 1; first <= last; first += 4) {
      step(`Je déchiffre la page ${first} sur ${last}`);
      const images: string[] = [];
      for (let n = first; n < first + 4 && n <= last; n++) images.push(await picture(await doc.getPage(n)));
      seen.push(await readScan({ images, premiere: first }));
    }
    return { ...read, text: seen.join("\n") };
  } finally {
    void job.destroy();
  }
}

type PdfPage = Awaited<ReturnType<Awaited<ReturnType<typeof import("pdfjs-dist/legacy/build/pdf.mjs")["getDocument"]>["promise"]>["getPage"]>>;

async function picture(page: PdfPage): Promise<string> {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 1500 / Math.max(base.width, base.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  page.cleanup();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.68));
  if (!blob) throw new Error("Cette page ne s'affiche pas.");
  return toBase64(new Uint8Array(await blob.arrayBuffer()));
}

/** Old files are not always in UTF-8. */
function decode(bytes: ArrayBuffer): string {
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

/** The words of a file, or a sentence that says why not. */
export async function readFile(file: File, step: Step = () => {}): Promise<Read> {
  if (!file.size) throw new Error(`« ${file.name} » est vide.`);
  if (file.size > LARGEST) throw new Error(`« ${file.name} » est trop lourd (80 Mo au plus).`);
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const magic = String.fromCharCode(...head);
  if (magic.startsWith("%PDF-") || /\.pdf$/i.test(file.name)) return readPdf(file, step);
  if (magic.startsWith("PK")) {
    const r = await readOffice(await file.arrayBuffer());
    if (!r) throw new Error(`Je ne sais pas lire « ${file.name} ». Exporte-le en PDF.`);
    return { name: file.name, kind: r.kind, pages: r.pages, text: r.text };
  }
  if (magic.startsWith("\xd0\xcf\x11\xe0")) throw new Error(`« ${file.name} » est dans un ancien format. Enregistre-le en PDF ou en ${/xls/i.test(file.name) ? ".xlsx" : /ppt/i.test(file.name) ? ".pptx" : ".docx"}.`);
  const bytes = await file.arrayBuffer();
  if (head.includes(0) && !/^text\//.test(file.type)) throw new Error(`Je ne sais pas lire « ${file.name} ».`);
  const text = decode(bytes);
  if (magic.startsWith("{\\rtf")) return { name: file.name, kind: "texte", pages: 0, text: rtf(text) };
  if (/\.html?$/i.test(file.name) || /html/.test(file.type)) return { name: file.name, kind: "page", pages: 0, text: readable(text, 900_000).text };
  return { name: file.name, kind: /\.[ct]sv$/i.test(file.name) ? "tableur" : "texte", pages: 0, text };
}

export interface Kept {
  id: string;
  nom: string;
  resume: string;
  detail: string;
}
export async function keepPaper(r: Read): Promise<Kept> {
  if (!r.text.replace(/\[page \d+\]/g, "").trim()) throw new Error(`Je n'ai trouvé aucun texte dans « ${r.name} ».`);
  return post<Kept>("/api/documents", { nom: r.name, genre: r.kind, pages: r.pages, texte: r.text.slice(0, 900_000) });
}

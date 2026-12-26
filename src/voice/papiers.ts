import { isPdf, readWords } from "@/core/files";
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

/** The words of a file, or a sentence that says why not. */
export async function readFile(file: File, step: Step = () => {}): Promise<Read> {
  if (!file.size) throw new Error(`« ${file.name} » est vide.`);
  if (file.size > LARGEST) throw new Error(`« ${file.name} » est trop lourd (80 Mo au plus).`);
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (isPdf(head) || /\.pdf$/i.test(file.name)) return readPdf(file, step);
  return { name: file.name, ...(await readWords(file.name, file.type, new Uint8Array(await file.arrayBuffer()))) };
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

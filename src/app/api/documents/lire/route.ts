import { owned } from "@/server/auth";
import { GeminiError } from "@/server/gemini";
import { readScan } from "@/server/papers";

export const maxDuration = 120;

/** Pages without words of their own: a scan, a photo. Gemini reads them. */
export const POST = owned(async (request) => {
  try {
    if (/pdf/.test(request.headers.get("content-type") ?? "")) {
      const pdf = Buffer.from(await request.arrayBuffer());
      if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") return Response.json({ error: "Ce fichier n'est pas un PDF." }, { status: 400 });
      return Response.json({ texte: await readScan({ pdf: pdf.toString("base64") }) });
    }
    const { images, premiere } = (await request.json()) as { images?: string[]; premiere?: number };
    const pages = (images ?? []).filter((x) => typeof x === "string" && x).slice(0, 6);
    if (!pages.length) return Response.json({ error: "Aucune page à lire." }, { status: 400 });
    return Response.json({ texte: await readScan({ images: pages, first: Math.max(1, Math.round(Number(premiere) || 1)) }) });
  } catch (e) {
    if (e instanceof GeminiError) return Response.json({ error: e.message, trouble: e.trouble }, { status: 502 });
    throw e;
  }
});

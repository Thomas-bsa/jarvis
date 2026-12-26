import type { Paper } from "@/core/types";
import { owned } from "@/server/auth";
import { KINDS, addPaper, describe } from "@/server/papers";

export const maxDuration = 60;

/** The device has read a file: here are its words. */
export const POST = owned(async (request) => {
  const { nom, genre, pages, texte } = (await request.json()) as { nom?: string; genre?: string; pages?: number; texte?: string };
  const text = String(texte ?? "").replace(/\0/g, "").trim();
  if (!text) return Response.json({ error: "Ce document ne contient pas de texte." }, { status: 400 });
  const paper = await addPaper({
    name: String(nom ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || "Document",
    kind: genre && genre in KINDS ? (genre as Paper["kind"]) : "texte",
    pages: Math.max(0, Math.round(Number(pages) || 0)),
    text,
  });
  return Response.json({ id: paper.id, nom: paper.name, resume: paper.summary, detail: describe(paper) });
});

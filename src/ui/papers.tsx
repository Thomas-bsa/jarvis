"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { dayOf, nearDay } from "@/core/time";
import type { Day, Local, Paper } from "@/core/types";
import { deletePaper, readPaper, renamePaper } from "@/server/actions/memory";
import { ACCEPTED } from "@/voice/papiers";
import { engine } from "./engine";
import { Icon, type IconName } from "./icons";
import { Button, Field, Problem, Remove, Sheet, useAct } from "./kit";
import { Nothing } from "./page";

// The documents handed over to Delta: in the memory page, and anywhere a file is dropped.

export type KnownPaper = Omit<Paper, "text"> & { id: string; at: Local; detail: string };

const ICONS: Record<Paper["kind"], IconName> = { pdf: "document", texte: "document", tableur: "protocoles", presentation: "ecran", image: "photo", page: "monde" };

export function Papers({ papers, search, today }: { papers: KnownPaper[]; search: string; today: Day }) {
  const [open, setOpen] = useState<KnownPaper | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const shown = open && (papers.find((p) => p.id === open.id) ?? open);
  return (
    <>
      <Button icon="plus" onClick={() => file.current?.click()}>
        Confier un document
      </Button>
      <FileInput input={file} />
      {!papers.length &&
        (search ? (
          <Nothing>Rien ne correspond à « {search} ».</Nothing>
        ) : (
          <Nothing>Aucun document. Confie à Delta un contrat, un cours, une facture ou un tableau (PDF, Word, Excel, PowerPoint, texte), puis pose-lui tes questions. Sur un ordinateur, dépose simplement le fichier sur la page.</Nothing>
        ))}
      <ul className="mt-4 divide-y divide-trait">
        {papers.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => setOpen(p)} className="group flex w-full items-start gap-3 py-3.5 text-left">
              <Icon name={ICONS[p.kind]} className="mt-1 size-5 shrink-0 text-brume" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif text-lg leading-snug group-hover:text-glace">{p.name}</span>
                <span className="mt-0.5 line-clamp-2 text-sm text-brume">{p.summary}</span>
                <span className="mt-0.5 block text-[0.8125rem] text-brume/80">
                  {p.detail}, {nearDay(dayOf(p.at), today)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {shown && (
        <Sheet title={shown.name} wide onClose={() => setOpen(null)}>
          <PaperView key={shown.id} paper={shown} onClose={() => setOpen(null)} />
        </Sheet>
      )}
    </>
  );
}

function PaperView({ paper, onClose }: { paper: KnownPaper; onClose: () => void }) {
  const router = useRouter();
  const { run, busy, error } = useAct();
  const [text, setText] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  useEffect(() => {
    let mine = true;
    readPaper(paper.id).then(
      (t) => mine && setText(t),
      () => mine && setText("")
    );
    return () => {
      mine = false;
    };
  }, [paper.id]);
  return (
    <>
      <p className="leading-relaxed">{paper.summary}</p>
      <form
        className="mt-5 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void engine.wake({ say: `D'après le document « ${paper.name} » : ${question.trim() || "fais-m'en un résumé."}`, quiet: true });
          router.push("/");
        }}
      >
        <Field label="Ta question sur ce document" className="flex-1">
          <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={400} placeholder="Quelles sont les dates importantes ?" className="champ" />
        </Field>
        <Button type="submit" tone="plein" className="min-h-[2.875rem]">
          Demander
        </Button>
      </form>
      <h3 className="mt-6 text-sm text-brume">Ce que Delta y a lu</h3>
      <pre className="mt-1.5 max-h-72 overflow-auto rounded-lg border border-trait p-3 font-sans text-sm leading-relaxed whitespace-pre-wrap text-brume">
        {text === null ? "Un instant…" : text ? `${text.slice(0, 30000)}${text.length > 30000 ? "\n(…)" : ""}` : "Le texte n'est pas arrivé."}
      </pre>
      <div className="mt-5 flex flex-wrap gap-2 border-t border-trait pt-4">
        {name === null ? (
          <Button icon="crayon" onClick={() => setName(paper.name)}>
            Renommer
          </Button>
        ) : (
          <form
            className="flex flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => renamePaper(paper.id, name), () => setName(null));
            }}
          >
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={120} aria-label="Nom du document" className="champ" />
            <Button type="submit" busy={busy}>
              Enregistrer
            </Button>
          </form>
        )}
        <Remove label="Supprimer" busy={busy} onConfirm={() => run(() => deletePaper(paper.id), onClose)} />
      </div>
      <Problem>{error}</Problem>
    </>
  );
}

/** The browser's own window to choose files. */
export function FileInput({ input, onTaken }: { input: React.RefObject<HTMLInputElement | null>; onTaken?: () => void }) {
  return (
    <input
      ref={input}
      type="file"
      multiple
      accept={ACCEPTED}
      className="hidden"
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = "";
        if (!files.length) return;
        void engine.takeFiles(files);
        onTaken?.();
      }}
    />
  );
}

/** A file dropped or pasted anywhere is for Delta. */
export function DropZone() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    let depth = 0;
    const files = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => {
      if (!files(e)) return;
      depth++;
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (files(e) && --depth <= 0) setOver(false);
    };
    const move = (e: DragEvent) => files(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      const given = [...(e.dataTransfer?.files ?? [])];
      if (given.length) void engine.takeFiles(given);
    };
    const paste = (e: ClipboardEvent) => {
      const given = [...(e.clipboardData?.files ?? [])];
      // Copied from a word processor, a text comes with a picture of itself: the text is what is wanted.
      if (!given.length || e.clipboardData?.types.includes("text/plain")) return;
      e.preventDefault();
      void engine.takeFiles(given);
    };
    addEventListener("dragenter", enter);
    addEventListener("dragleave", leave);
    addEventListener("dragover", move);
    addEventListener("drop", drop);
    addEventListener("paste", paste);
    return () => {
      removeEventListener("dragenter", enter);
      removeEventListener("dragleave", leave);
      removeEventListener("dragover", move);
      removeEventListener("drop", drop);
      removeEventListener("paste", paste);
    };
  }, []);
  if (!over) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-nuit/85 p-6">
      <p className="flex items-center gap-3 rounded-2xl border border-dashed border-glace px-8 py-6 font-serif text-xl text-glace">
        <Icon name="document" className="size-6" />
        Dépose, je lis
      </p>
    </div>
  );
}

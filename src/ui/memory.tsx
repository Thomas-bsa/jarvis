"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { plural } from "@/core/text";
import { clock, dayOf, duration, hourOf, minutesBetween, nearDay } from "@/core/time";
import { MEMORY_VIEWS, type Day, type Fact, type Local, type MemoryView } from "@/core/types";
import { deleteFact, deleteNote, saveFact, saveNote } from "@/server/actions/memory";
import { Icon } from "./icons";
import { Button, Field, IconButton, Problem, Remove, Sheet, useAct } from "./kit";
import { Nothing, Page } from "./page";
import { Papers, type KnownPaper } from "./papers";

/** Formulas weigh a lot: loaded only when a note is opened. */
const Markdown = dynamic(() => import("./panels/markdown"));

const NAMES: Record<MemoryView, string> = { faits: "Ce que Delta sait", notes: "Notes", documents: "Documents", conversations: "Conversations" };

type KnownFact = Fact & { id: string; at: Local };
interface KnownNote {
  id: string;
  title: string;
  body: string;
  at: Local;
}
interface KnownTalk {
  id: string;
  title: string;
  summary: string;
  start: Local;
  end: Local;
}

export interface MemoryPageProps {
  view: MemoryView;
  search: string;
  now: Local;
  learns: boolean;
  keeps: boolean;
  counts: Record<MemoryView, number>;
  facts: KnownFact[];
  notes: KnownNote[];
  /** The note to open at once: a notification leads to it. */
  note: string | null;
  papers: KnownPaper[];
  talks: KnownTalk[];
}

const address = (view: MemoryView, search: string) => {
  const q = new URLSearchParams({ ...(view === "faits" ? {} : { vue: view }), ...(search ? { q: search } : {}) }).toString();
  return `/memoire${q ? `?${q}` : ""}`;
};

export function MemoryPage(p: MemoryPageProps) {
  const today = dayOf(p.now);
  return (
    <Page title="Mémoire">
      <div className="mt-6 flex flex-col gap-4 border-b border-trait lg:flex-row lg:items-end lg:justify-between">
        <nav aria-label="Vues" className="-mx-5 flex gap-6 overflow-x-auto px-5 [scrollbar-width:none] max-lg:order-2 lg:mx-0 lg:px-0">
          {MEMORY_VIEWS.map((v) => (
            <Link
              key={v}
              href={address(v, p.search)}
              scroll={false}
              aria-current={v === p.view ? "page" : undefined}
              className="-mb-px flex shrink-0 items-baseline gap-1.5 border-b-2 border-transparent pt-2 pb-3 text-brume hover:text-encre aria-[current]:border-glace aria-[current]:text-encre"
            >
              {NAMES[v]}
              <span className="releve text-brume">{p.counts[v]}</span>
            </Link>
          ))}
        </nav>
        <Search key={p.view} view={p.view} search={p.search} />
      </div>

      <div className="mt-6">
        {p.view === "faits" && <Facts facts={p.facts} search={p.search} today={today} learns={p.learns} />}
        {p.view === "notes" && <Notes notes={p.notes} first={p.note} search={p.search} today={today} />}
        {p.view === "documents" && <Papers papers={p.papers} search={p.search} today={today} />}
        {p.view === "conversations" && <Talks talks={p.talks} search={p.search} today={today} keeps={p.keeps} />}
      </div>
    </Page>
  );
}

function Search({ view, search }: { view: MemoryView; search: string }) {
  const router = useRouter();
  const [text, setText] = useState(search);
  const asked = useRef(search);
  useEffect(() => {
    if (text.trim() === asked.current) return;
    const t = setTimeout(() => {
      asked.current = text.trim();
      router.replace(address(view, text.trim()), { scroll: false });
    }, 250);
    return () => clearTimeout(t);
  }, [text, view, router]);
  return (
    <label className="relative block lg:mb-3 lg:w-72">
      <span className="sr-only">Chercher dans la mémoire</span>
      <Icon name="chercher" className="pointer-events-none absolute top-1/2 left-3 size-[1.125rem] -translate-y-1/2 text-brume" />
      <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Chercher" maxLength={100} className="champ !pl-10" />
    </label>
  );
}

const missing = (search: string) => <Nothing>Rien ne correspond à « {search} ».</Nothing>;

// ---------- Facts ----------

function Facts({ facts, search, today, learns }: { facts: KnownFact[]; search: string; today: Day; learns: boolean }) {
  const { run, busy, error } = useAct();
  const [text, setText] = useState("");
  return (
    <>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => saveFact(null, text), () => setText(""));
        }}
      >
        <Field label="Apprends quelque chose à Delta" className="flex-1">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={400} placeholder="Je suis allergique aux arachides" className="champ" />
        </Field>
        <Button type="submit" busy={busy} disabled={!text.trim()} className="min-h-[2.875rem]">
          Retenir
        </Button>
      </form>
      <Problem>{error}</Problem>
      {!facts.length &&
        (search ? missing(search) : <Nothing>{learns ? "Delta ne sait encore rien. Ce que tu lui confies en parlant s'inscrira ici, et tu pourras tout corriger." : "Delta ne sait rien, et n'apprend rien de tes conversations : c'est ton réglage. Tu peux lui confier quelque chose ci-dessus."}</Nothing>)}
      <ul className="mt-4 divide-y divide-trait">
        {facts.map((f) => (
          <FactRow key={f.id} fact={f} today={today} />
        ))}
      </ul>
    </>
  );
}

function FactRow({ fact, today }: { fact: KnownFact; today: Day }) {
  const { run, busy, error } = useAct();
  const [text, setText] = useState<string | null>(null);
  if (text !== null) {
    return (
      <li className="py-3">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => saveFact(fact.id, text), () => setText(null));
          }}
        >
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={400} rows={2} autoFocus aria-label="Ce que Delta sait" className="champ" />
          <Problem>{error}</Problem>
          <div className="flex gap-2">
            <Button type="submit" tone="plein" busy={busy}>
              Corriger
            </Button>
            <Button tone="nu" onClick={() => setText(null)}>
              Annuler
            </Button>
          </div>
        </form>
      </li>
    );
  }
  return (
    <li className="flex items-start gap-2 py-3">
      <p className="flex-1 pt-1.5">
        <span className="font-serif text-[1.125rem] leading-snug">{fact.text}</span>
        <span className="mt-0.5 block text-[0.8125rem] text-brume">
          {fact.from === "appris" ? "Retenu d'une conversation" : "Tu l'as dit"}, {nearDay(dayOf(fact.at), today)}
          {fact.was && `. Avant : ${fact.was}`}
        </span>
        {error && <span className="block text-sm text-braise">{error}</span>}
      </p>
      <IconButton icon="crayon" label="Corriger" onClick={() => setText(fact.text)} />
      <Remove small label="Oublier" busy={busy} onConfirm={() => run(() => deleteFact(fact.id))} />
    </li>
  );
}

// ---------- Notes ----------

function Notes({ notes, first, search, today }: { notes: KnownNote[]; first: string | null; search: string; today: Day }) {
  const [open, setOpen] = useState<KnownNote | "new" | null>(() => notes.find((n) => n.id === first) ?? null);
  // The open note follows what is saved.
  const shown = open && open !== "new" ? (notes.find((n) => n.id === open.id) ?? open) : null;
  return (
    <>
      <Button icon="plus" onClick={() => setOpen("new")}>
        Nouvelle note
      </Button>
      {!notes.length && (search ? missing(search) : <Nothing>Aucune note. Dis à Delta « Note que… », ou demande-lui de garder ce qui est au tableau.</Nothing>)}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {notes.map((n) => (
          <li key={n.id}>
            <button type="button" onClick={() => setOpen(n)} className="cadre flex size-full flex-col items-start p-4 text-left transition-colors hover:[--coin:var(--color-glace)]">
              <span className="block font-serif text-lg leading-snug">{n.title}</span>
              <span className="mt-1 line-clamp-3 text-sm text-brume">{n.body.replace(/[#*_`$>|]|^-\s/gm, "")}</span>
              <span className="mt-2 block text-[0.8125rem] text-brume/80 first-letter:uppercase">{nearDay(dayOf(n.at), today)}</span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <Sheet title={shown ? shown.title : "Nouvelle note"} wide onClose={() => setOpen(null)}>
          <NoteView key={shown?.id ?? "new"} note={shown} onClose={() => setOpen(null)} />
        </Sheet>
      )}
    </>
  );
}

function NoteView({ note, onClose }: { note: KnownNote | null; onClose: () => void }) {
  const { run, busy, error } = useAct();
  const [writing, setWriting] = useState(!note);
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");

  if (note && !writing) {
    return (
      <>
        <Markdown text={note.body || "*Note vide*"} />
        <div className="mt-6 flex gap-2 border-t border-trait pt-4">
          <Button icon="crayon" onClick={() => setWriting(true)}>
            Modifier
          </Button>
          <Remove label="Supprimer" busy={busy} onConfirm={() => run(() => deleteNote(note.id), onClose)} />
        </div>
        <Problem>{error}</Problem>
      </>
    );
  }
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveNote(note?.id ?? null, { title, body }), () => (note ? setWriting(false) : onClose()));
      }}
    >
      <Field label="Titre">
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoFocus={!note} className="champ" />
      </Field>
      <Field label="Texte" hint="**gras**, listes avec des tirets, formules entre $…$.">
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={12} maxLength={40000} className="champ min-h-48" />
      </Field>
      <Problem>{error}</Problem>
      <div className="flex gap-2">
        <Button type="submit" tone="plein" busy={busy}>
          Enregistrer
        </Button>
        {note && (
          <Button tone="nu" onClick={() => setWriting(false)}>
            Annuler
          </Button>
        )}
      </div>
    </form>
  );
}

// ---------- Conversations ----------

function Talks({ talks, search, today, keeps }: { talks: KnownTalk[]; search: string; today: Day; keeps: boolean }) {
  if (!talks.length) {
    return search ? missing(search) : <Nothing>{keeps ? "Tes conversations avec Delta apparaîtront ici, avec un résumé." : "Delta ne garde pas tes conversations : c'est ton réglage."}</Nothing>;
  }
  const days = [...new Set(talks.map((t) => dayOf(t.start)))];
  return (
    <>
      {!search && <p className="mb-2 text-[0.9375rem] text-brume">{plural(talks.length, "conversation gardée", "conversations gardées")}. Delta s&apos;en souvient quand tu lui parles.</p>}
      {days.map((day) => (
        <section key={day} className="mt-6">
          <h2 className="text-sm text-brume first-letter:uppercase">{nearDay(day, today)}</h2>
          <ul className="divide-y divide-trait">
            {talks
              .filter((t) => dayOf(t.start) === day)
              .map((t) => (
                <li key={t.id}>
                  <Link href={`/memoire/${t.id}`} className="group grid grid-cols-[3.5rem_1fr] items-baseline gap-3 py-3.5">
                    <span className="releve text-brume">{clock(hourOf(t.start))}</span>
                    <span>
                      <span className="font-serif text-lg leading-snug group-hover:text-glace">{t.title}</span>
                      {t.summary && <span className="mt-0.5 line-clamp-2 text-sm text-brume">{t.summary}</span>}
                      <span className="mt-0.5 block text-[0.8125rem] text-brume/80">{duration(Math.max(1, minutesBetween(t.start, t.end)))}</span>
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </>
  );
}

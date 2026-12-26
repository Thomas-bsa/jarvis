import type { Metadata } from "next";
import { fold } from "@/core/text";
import { now, toLocal } from "@/core/time";
import { MEMORY_VIEWS, type MemoryView } from "@/core/types";
import { requireOwner } from "@/server/auth";
import { db } from "@/server/db";
import { describe } from "@/server/papers";
import { getProfile } from "@/server/profile";
import { MemoryPage } from "@/ui/memory";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mémoire" };

export default async function Memoire({ searchParams }: PageProps<"/memoire">) {
  await requireOwner();
  const { vue, q, note: opened } = await searchParams;
  const view: MemoryView = MEMORY_VIEWS.includes(vue as MemoryView) ? (vue as MemoryView) : "faits";
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const wanted = fold(search);
  const profile = await getProfile();
  const tz = profile.city.tz;
  const has = (...texts: string[]) => !wanted || texts.some((t) => fold(t).includes(wanted));

  const [{ fact, note }, talk, paper] = await Promise.all([
    db.several("fact", "note"),
    // The words of every conversation are heavy: they are read only to be searched.
    db.all("talk", { newest: true, limit: 300, omit: wanted && view === "conversations" ? [] : ["lines"] }),
    db.all("document", { newest: true, limit: 300, omit: wanted && view === "documents" ? [] : ["text"] }),
  ]);
  const local = (iso: string) => toLocal(new Date(iso), tz);

  return (
    <MemoryPage
      view={view}
      search={search}
      now={now(tz)}
      learns={profile.learn}
      keeps={profile.keepTalks}
      counts={{ faits: fact.length, notes: note.length, documents: paper.length, conversations: talk.length }}
      facts={view === "faits" ? fact.filter((f) => has(f.text)).reverse().map((f) => ({ id: f.id, text: f.text, from: f.from, was: f.was, at: local(f.created) })) : []}
      notes={view === "notes" ? note.filter((n) => has(n.title, n.body)).reverse().map((n) => ({ id: n.id, title: n.title, body: n.body, at: local(n.created) })) : []}
      note={typeof opened === "string" ? opened : null}
      papers={
        view === "documents"
          ? paper
              .filter((p) => has(p.name, p.summary, p.text ?? ""))
              .map((p) => ({ id: p.id, name: p.name, kind: p.kind, pages: p.pages, summary: p.summary, detail: describe(p), at: local(p.created) }))
          : []
      }
      talks={
        view === "conversations"
          ? talk
              .filter((t) => has(t.title, t.summary, ...(t.lines ?? []).map((l) => l.text)))
              .map((t) => ({ id: t.id, title: t.title, summary: t.summary, start: local(t.start), end: local(t.end) }))
          : []
      }
    />
  );
}

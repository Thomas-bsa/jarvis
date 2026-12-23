"use client";

import { useOptimistic, useState } from "react";
import { nearDay } from "@/core/time";
import type { Day, ListItem } from "@/core/types";
import { addItem, changeItem, deleteItems } from "@/server/actions/agenda";
import { Icon } from "./icons";
import { Button, IconButton, Problem, Remove, useAct } from "./kit";

export type Entry = ListItem & { id: string };

const TODO = "À faire";

/** Every list, the one with things to do first. */
export function Lists({ entries, today }: { entries: Entry[]; today: Day }) {
  const [fresh, setFresh] = useState<string | null>(null);
  const names = [...new Set([TODO, ...entries.map((e) => e.list)])];
  return (
    <div className="space-y-8">
      {names.map((name) => (
        <List key={name} name={name} entries={entries.filter((e) => e.list === name)} today={today} />
      ))}
      {fresh === null ? (
        <Button tone="nu" icon="plus" className="-ml-2" onClick={() => setFresh("")}>
          Nouvelle liste
        </Button>
      ) : (
        <NewList names={names} onDone={() => setFresh(null)} />
      )}
    </div>
  );
}

const rank = (e: Entry) => `${e.done ? 1 : 0}${e.due ?? "9999"}`;

function List({ name, entries, today }: { name: string; entries: Entry[]; today: Day }) {
  const { run, busy, error } = useAct();
  const [text, setText] = useState("");
  const sorted = [...entries].sort((a, b) => rank(a).localeCompare(rank(b)));
  const done = entries.filter((e) => e.done);
  return (
    <div>
      <h3 className="flex min-h-9 items-center justify-between text-sm text-brume">
        {name}
        {done.length > 0 && <Remove label={done.length > 1 ? `Effacer les ${done.length} terminés` : "Effacer le terminé"} busy={busy} onConfirm={() => run(() => deleteItems(...done.map((e) => e.id)))} />}
      </h3>
      <ul>
        {sorted.map((e) => (
          <Item key={e.id} entry={e} today={today} />
        ))}
      </ul>
      <form
        className="mt-1 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) run(() => addItem(name, text, null), () => setText(""));
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} aria-label={`Ajouter à la liste ${name}`} placeholder="Ajouter" className="champ" />
        <IconButton type="submit" icon="plus" label="Ajouter" disabled={busy || !text.trim()} />
      </form>
      <Problem>{error}</Problem>
    </div>
  );
}

function Item({ entry, today }: { entry: Entry; today: Day }) {
  const { run, busy, error } = useAct();
  const [done, setDone] = useOptimistic(entry.done);
  const [editing, setEditing] = useState(false);
  const late = entry.due && entry.due < today && !done;

  if (editing) return <EditItem entry={entry} onDone={() => setEditing(false)} />;
  return (
    <li className="group flex items-start">
      <label className="flex min-h-11 flex-1 items-start gap-3 py-2.5 leading-snug">
        <input
          type="checkbox"
          checked={done}
          className="mt-0.5 size-[1.125rem] shrink-0"
          onChange={(e) => {
            const value = e.target.checked;
            run(() => {
              setDone(value);
              return changeItem(entry.id, { done: value });
            });
          }}
        />
        <span className={done ? "text-brume line-through decoration-brume/50" : ""}>
          {entry.text}
          {entry.due && !done && <span className={`block text-[0.8125rem] ${late ? "text-braise" : "text-brume"}`}>{late ? `en retard, ${nearDay(entry.due, today)}` : nearDay(entry.due, today)}</span>}
          {error && <span className="block text-[0.8125rem] text-braise">{error}</span>}
        </span>
      </label>
      <IconButton icon="crayon" label={`Modifier « ${entry.text} »`} onClick={() => setEditing(true)} disabled={busy} className="opacity-60 group-hover:opacity-100 focus-visible:opacity-100" />
    </li>
  );
}

function EditItem({ entry, onDone }: { entry: Entry; onDone: () => void }) {
  const { run, busy, error } = useAct();
  const [text, setText] = useState(entry.text);
  const [due, setDue] = useState(entry.due ?? "");
  return (
    <li className="my-1 rounded-xl border border-trait p-3">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => changeItem(entry.id, { text, due: due || null }), onDone);
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} required maxLength={200} autoFocus aria-label="Texte" className="champ" />
        <label className="flex items-center gap-3 text-sm text-brume">
          Pour le
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="champ !w-44" />
        </label>
        <Problem>{error}</Problem>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" tone="plein" busy={busy}>
            Enregistrer
          </Button>
          <Button tone="nu" onClick={onDone}>
            Annuler
          </Button>
          <Remove label="Supprimer" busy={busy} onConfirm={() => run(() => deleteItems(entry.id), onDone)} />
        </div>
      </form>
    </li>
  );
}

function NewList({ names, onDone }: { names: string[]; onDone: () => void }) {
  const { run, busy, error } = useAct();
  const [name, setName] = useState("");
  const [first, setFirst] = useState("");
  // The same list written with other capitals is the same list.
  const known = names.find((n) => n.toLowerCase() === name.trim().toLowerCase());
  return (
    <form
      className="space-y-3 rounded-xl border border-trait p-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addItem(known ?? name, first, null), onDone);
      }}
    >
      <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} autoFocus aria-label="Nom de la liste" placeholder="Nom : Courses, Films à voir…" className="champ" />
      <input value={first} onChange={(e) => setFirst(e.target.value)} required maxLength={200} aria-label="Premier élément" placeholder="Premier élément" className="champ" />
      <Problem>{error}</Problem>
      <div className="flex gap-2">
        <Button type="submit" tone="plein" busy={busy}>
          <Icon name="coche" className="size-4" /> Créer
        </Button>
        <Button tone="nu" onClick={onDone}>
          Annuler
        </Button>
      </div>
    </form>
  );
}

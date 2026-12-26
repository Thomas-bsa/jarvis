"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { commandsFor, look, type Command, type GroupId } from "@/core/commands";
import { instant } from "@/core/instant";
import { isPhone } from "@/voice/appareil";
import { engine, useEngine } from "./engine";
import { Icon, type IconName } from "./icons";
import { IconButton } from "./kit";

const ICONS: Record<GroupId, IconName> = {
  aussitot: "minuteur",
  ordinateur: "ordinateur",
  protocoles: "protocoles",
  journee: "journee",
  memoire: "memoire",
  web: "monde",
  courrier: "courrier",
  apprendre: "crayon",
  delta: "nouveau",
  pages: "droite",
};

export interface PaletteProps {
  health: boolean;
  protocols: string[];
}

/** Everything that can be asked, one shortcut away (Ctrl K), or by saying "aide". */
export function Palette(props: PaletteProps) {
  const open = useEngine((s) => s.palette);
  return open ? <Box {...props} /> : null;
}

interface RowProps {
  id: string;
  row: number;
  on: boolean;
  icon: IconName;
  onPoint: (row: number) => void;
  onChoose: () => void;
  children: React.ReactNode;
}

function Row({ id, row, on, icon, onPoint, onChoose, children }: RowProps) {
  return (
    <div
      id={`${id}-${row}`}
      role="option"
      aria-selected={on}
      data-row={row}
      onPointerMove={() => !on && onPoint(row)}
      onClick={onChoose}
      className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 leading-snug ${on ? "bg-white/7" : ""}`}
    >
      <Icon name={icon} className={`size-[1.125rem] ${on ? "text-glace" : "text-brume"}`} />
      <span className="min-w-0 break-words">{children}</span>
    </div>
  );
}

function Box({ health, protocols }: PaletteProps) {
  const router = useRouter();
  const path = usePathname();
  const id = useId();
  const box = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  /** The beginning of a sentence that the owner is finishing. */
  const [begun, setBegun] = useState("");
  const all = useMemo(() => commandsFor({ health, protocols, phone: isPhone() }), [health, protocols]);

  const free = text.trim();
  const finishing = Boolean(begun) && text.startsWith(begun);
  const groups = finishing ? [] : look(all, text);
  const rows: (Command | null)[] = groups.flatMap((g) => g.items);
  // Whatever is typed can be said to Delta as it is.
  const canSay = Boolean(free) && (!finishing || free.length > begun.trim().length);
  if (canSay) rows.push(null);
  const current = Math.min(at, rows.length - 1);

  useEffect(() => {
    const d = box.current!;
    // On a phone, the keyboard would hide the list: it waits to be asked.
    d.toggleAttribute("autofocus", isPhone());
    d.showModal();
    if (isPhone()) field.current?.blur();
    // The browser says so a little later, and only it knows about a phone's "back".
    const closed = () => engine.palette(false);
    d.addEventListener("close", closed);
    return () => d.removeEventListener("close", closed);
  }, []);

  /** At once: whoever calls it again right after Escape must find it. */
  const shut = () => {
    box.current?.close();
    engine.palette(false);
  };
  const say = (words: string) => {
    shut();
    if (engine.order(words)) return;
    engine.say(words);
    if (path !== "/") router.push("/");
  };
  const choose = (c: Command | null) => {
    if (!c) return say(free);
    if (c.open) {
      const start = `${c.label} `;
      setBegun(start);
      setText(start);
      setAt(0);
      field.current?.focus();
      return;
    }
    if (c.path) {
      shut();
      router.push(c.path);
      return;
    }
    say(c.say ?? c.label);
  };
  const move = (to: number) => {
    if (!rows.length) return;
    const next = (to + rows.length) % rows.length;
    setAt(next);
    list.current?.querySelector(`[data-row="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };

  const starts = groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + g.items.length, 0));
  const last = rows.length - 1;

  return (
    <dialog
      ref={box}
      aria-label="Tout ce que tu peux demander"
      onClick={(e) => e.target === e.currentTarget && shut()}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        shut();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-nuit-2 backdrop:bg-black/60 open:flex open:animate-monter sm:mx-auto sm:mt-[12dvh] sm:h-auto sm:max-h-[70dvh] sm:max-w-xl sm:rounded-2xl sm:border sm:border-trait-fort"
    >
      <div className="flex min-h-0 w-full flex-col">
        <form
          className="flex shrink-0 items-center gap-2 border-b border-trait pt-[env(safe-area-inset-top)] pr-2 pl-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (rows.length) choose(rows[current]);
          }}
        >
          <Icon name="chercher" className="size-5 text-brume" />
          <input
            ref={field}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setAt(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") move(current + 1);
              else if (e.key === "ArrowUp") move(current - 1);
              else return;
              e.preventDefault();
            }}
            role="combobox"
            aria-expanded
            aria-controls={`${id}-list`}
            aria-activedescendant={rows.length ? `${id}-${current}` : undefined}
            aria-label="Chercher, ou écrire à Delta"
            placeholder="Que veux-tu faire ?"
            autoComplete="off"
            enterKeyHint="go"
            maxLength={2000}
            className="h-14 min-w-0 flex-1 bg-transparent text-[1.0625rem] outline-none"
          />
          <IconButton icon="fermer" label="Fermer" onClick={shut} />
        </form>
        <div ref={list} id={`${id}-list`} role="listbox" aria-label="Demandes" className="min-h-0 overflow-y-auto overscroll-contain p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
          {finishing && !canSay && <p className="px-3 py-4 text-brume">Termine la phrase, puis valide.</p>}
          {groups.map((g, n) => (
            <div key={g.id} role="group" aria-labelledby={`${id}-${g.id}`} className="pb-2">
              <p id={`${id}-${g.id}`} className="px-3 pt-3 pb-1 text-[0.8125rem] text-brume">
                {g.title}
              </p>
              {g.items.map((c, i) => (
                <Row key={c.label} id={id} row={starts[n] + i} on={starts[n] + i === current} icon={ICONS[g.id]} onPoint={setAt} onChoose={() => choose(c)}>
                  {c.label}
                  {c.open && <span className="text-brume"> …</span>}
                </Row>
              ))}
            </div>
          ))}
          {canSay && (
            <Row id={id} row={last} on={last === current} icon="message" onPoint={setAt} onChoose={() => choose(null)}>
              <span className="text-brume">{instant(free) ? "Faire tout de suite : " : "Demander à Delta : "}</span>
              {free}
            </Row>
          )}
        </div>
        <p className="shrink-0 border-t border-trait px-4 py-2 text-[0.8125rem] text-brume max-sm:hidden">Flèches pour choisir, Entrée pour lancer, Échap pour fermer.</p>
      </div>
    </dialog>
  );
}

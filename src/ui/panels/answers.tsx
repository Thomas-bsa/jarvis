"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { hostOf } from "@/core/citations";
import { clock, dayOf, hourOf, nearDay } from "@/core/time";
import type { MailLine, Panel } from "@/core/types";
import { engine } from "../engine";
import { Icon } from "../icons";
import { Button, Field, Problem } from "../kit";

// What comes from outside (the web, the mail), and what waits for the owner's word.

const Markdown = dynamic(() => import("./markdown"), { loading: () => <p className="animate-pouls text-sm text-brume">Je prépare l&apos;affichage.</p> });

type Of<K extends Panel["kind"]> = { panel: Extract<Panel, { kind: K }> };

const chip = "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border border-trait px-3 text-[0.8125rem] text-brume transition-colors hover:border-trait-fort hover:text-encre";

export function Web({ panel }: Of<"web">) {
  return (
    <div>
      <Markdown text={panel.markdown} />
      {panel.sources.length > 0 && (
        <ol className="mt-3 space-y-1.5 border-t border-trait pt-3 text-sm">
          {panel.sources.map((s, i) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer" className="group flex items-baseline gap-2">
                <span className="releve text-brume">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate group-hover:text-glace">{s.title}</span>
                {hostOf(s.url) !== s.title && <span className="shrink-0 text-[0.8125rem] text-brume">{hostOf(s.url)}</span>}
              </a>
            </li>
          ))}
        </ol>
      )}
      {panel.searches.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-1.5">
          {panel.searches.map((q) => (
            <a key={q} href={`https://www.google.com/search?q=${encodeURIComponent(q)}`} target="_blank" rel="noreferrer" className={chip}>
              <Icon name="chercher" className="size-3.5 shrink-0" />
              <span className="truncate">{q}</span>
            </a>
          ))}
        </p>
      )}
    </div>
  );
}

/** Delta has asked: the owner can answer with a finger. */
export function Approval({ panel }: Of<"accord">) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const answer = (yes: boolean) => {
    setBusy(true);
    setError("");
    engine
      .answerHeld(panel.id, panel.held, yes)
      .then((r) => !r.ok && setError(r.message))
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <div>
      <p className="leading-snug">Delta va {panel.what}. D&apos;accord ?</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button tone="plein" icon="coche" busy={busy} onClick={() => answer(true)}>
          {panel.button}
        </Button>
        <Button tone="nu" busy={busy} onClick={() => answer(false)}>
          Non
        </Button>
      </div>
      <Problem>{error}</Problem>
    </div>
  );
}

/** A message to send: it leaves only from here, or on a clear "yes". */
export function Draft({ panel }: Of<"brouillon">) {
  const [mail, setMail] = useState({ a: panel.to, objet: panel.subject, texte: panel.body });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const touched = useRef(false);

  // What is corrected here must also hold if the owner says "send it" aloud.
  useEffect(() => {
    if (!touched.current) return;
    const t = setTimeout(() => void engine.keepDraft(panel.held, mail), 500);
    return () => clearTimeout(t);
  }, [mail, panel.held]);
  const change = (part: Partial<typeof mail>) => {
    touched.current = true;
    setMail({ ...mail, ...part });
  };
  const answer = (yes: boolean) => {
    setBusy(true);
    setError("");
    engine
      .answerHeld(panel.id, panel.held, yes, yes ? mail : undefined)
      .then((r) => !r.ok && setError(r.message))
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        answer(true);
      }}
    >
      <Field label="À">
        <input type="email" multiple required value={mail.a} onChange={(e) => change({ a: e.target.value })} autoComplete="off" className="champ" />
      </Field>
      <Field label="Objet">
        <input value={mail.objet} onChange={(e) => change({ objet: e.target.value })} maxLength={200} className="champ" />
      </Field>
      <Field label="Message">
        <textarea value={mail.texte} onChange={(e) => change({ texte: e.target.value })} required rows={8} maxLength={20000} className="champ" />
      </Field>
      <Problem>{error}</Problem>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" tone="plein" icon="envoyer" busy={busy}>
          Envoyer
        </Button>
        <Button tone="nu" busy={busy} onClick={() => answer(false)}>
          Abandonner
        </Button>
        <span className="text-[0.8125rem] text-brume">Depuis {panel.from}</span>
      </div>
    </form>
  );
}

const when = (at: string, today: string) => (dayOf(at) === today ? clock(hourOf(at)) : nearDay(dayOf(at), today));

export function Mails({ panel, today }: Of<"mails"> & { today: string }) {
  if (!panel.mails.length) return <p className="text-brume">Aucun message.</p>;
  return (
    <ul className="divide-y divide-trait">
      {panel.mails.map((m) => (
        <li key={m.id}>
          <MailRow mail={m} today={today} />
        </li>
      ))}
    </ul>
  );
}

function MailRow({ mail: m, today }: { mail: MailLine; today: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        engine
          .openMail(m.id)
          .catch((e: Error) => engine.tell(e.message, "souci"))
          .finally(() => setBusy(false));
      }}
      className="group block w-full py-2.5 text-left disabled:opacity-50"
    >
      <span className="flex items-baseline gap-2">
        {m.unread && <span className="size-1.5 shrink-0 -translate-y-0.5 rounded-full bg-glace" aria-label="Non lu" />}
        <span className={`min-w-0 flex-1 truncate ${m.unread ? "font-medium" : ""}`}>{m.from}</span>
        <span className="shrink-0 text-[0.8125rem] text-brume">{when(m.at, today)}</span>
      </span>
      <span className="mt-0.5 block truncate text-[0.9375rem] group-hover:text-glace">{m.subject || "(sans objet)"}</span>
      <span className="block truncate text-[0.8125rem] text-brume">{m.preview}</span>
    </button>
  );
}

export function Mail({ panel, today }: Of<"mail"> & { today: string }) {
  const { mail: m } = panel;
  return (
    <div>
      <p className="text-sm text-brume">
        <span className="text-encre">{m.from}</span> {m.address !== m.from && `<${m.address}>`}, {when(m.at, today)}
      </p>
      <p className="mt-3 max-h-[50vh] overflow-y-auto text-[0.9375rem] leading-relaxed break-words whitespace-pre-wrap">{panel.body || "(Message vide.)"}</p>
      {panel.files.length > 0 && (
        <p className="mt-3 flex flex-wrap gap-1.5">
          {panel.files.map((f, i) => (
            <span key={i} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-trait px-3 py-1 text-[0.8125rem] text-brume">
              <Icon name="trombone" className="size-3.5 shrink-0" />
              <span className="truncate">{f}</span>
            </span>
          ))}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button icon="crayon" onClick={() => engine.say(`Prépare une réponse au message « ${m.subject} » de ${m.from}.`)}>
          Répondre avec Delta
        </Button>
        <a href={`https://mail.google.com/mail/u/0/#all/${m.id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-brume hover:text-encre">
          Ouvrir dans Gmail
          <Icon name="dehors" className="size-4" />
        </a>
      </div>
    </div>
  );
}

/** Something to take elsewhere. Browsers often want a tap before they copy. */
export function Copyable({ panel }: Of<"copie">) {
  const [done, setDone] = useState(false);
  const copy = () =>
    navigator.clipboard?.writeText(panel.text).then(
      () => setDone(true),
      () => setDone(false)
    );
  useEffect(() => {
    let mine = true;
    navigator.clipboard?.writeText(panel.text).then(
      () => mine && setDone(true),
      () => {}
    );
    return () => {
      mine = false;
    };
  }, [panel.text]);
  const share = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <div>
      <p className="max-h-60 overflow-y-auto text-[0.9375rem] leading-relaxed break-words whitespace-pre-wrap">{panel.text}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button icon={done ? "coche" : "copier"} tone={done ? "calme" : "plein"} onClick={() => void copy()}>
          {done ? "Copié" : "Copier"}
        </Button>
        {share && (
          <Button icon="partager" onClick={() => void navigator.share({ text: panel.text }).catch(() => {})}>
            Partager
          </Button>
        )}
      </div>
    </div>
  );
}

/** Only the owner can hand over what they have copied. */
export function Paste() {
  const [error, setError] = useState("");
  return (
    <div>
      <p className="text-[0.9375rem] text-brume">Touche le bouton pour donner à Delta ce que tu as copié. Rien n&apos;est lu sans toi.</p>
      <Button tone="plein" icon="coller" className="mt-3" onClick={() => void engine.paste().catch((e: Error) => setError(e.message))}>
        Coller ici
      </Button>
      <Problem>{error}</Problem>
    </div>
  );
}

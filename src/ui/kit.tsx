"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import type { Outcome } from "@/server/actions/common";
import { Icon, type IconName } from "./icons";

// The few controls every page is made of.

const TONES = {
  plein: "bg-glace text-nuit hover:bg-white font-medium",
  calme: "border border-trait-fort text-encre hover:border-glace hover:text-glace",
  nu: "text-brume hover:text-encre",
  danger: "border border-braise/50 text-braise hover:bg-braise/10",
};

export interface ButtonProps extends React.ComponentProps<"button"> {
  tone?: keyof typeof TONES;
  icon?: IconName;
  busy?: boolean;
}

export function Button({ tone = "calme", icon, busy, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || busy}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-[10px] text-[0.9375rem] transition-colors duration-150 disabled:opacity-45 ${tone === "nu" ? "px-2" : "px-4"} ${TONES[tone]} ${className}`}
      {...rest}
    >
      {icon && <Icon name={icon} className="-ml-0.5 size-[1.125rem]" />}
      {children}
    </button>
  );
}

/** A button reduced to its icon; its name is read aloud and shown on hover. */
export function IconButton({ icon, label, className = "", ...rest }: React.ComponentProps<"button"> & { icon: IconName; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid size-10 shrink-0 place-items-center rounded-[10px] text-brume transition-colors hover:bg-white/5 hover:text-encre disabled:opacity-40 ${className}`}
      {...rest}
    >
      <Icon name={icon} />
    </button>
  );
}

/** Deletes on the second press only: no window to close, no accident either. */
export function Remove({ label, onConfirm, small = false, busy }: { label: string; onConfirm: () => void; small?: boolean; busy?: boolean }) {
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked) return;
    const t = setTimeout(() => setAsked(false), 3500);
    return () => clearTimeout(t);
  }, [asked]);
  const press = () => {
    if (asked) onConfirm();
    setAsked(!asked);
  };
  if (small && !asked) return <IconButton icon="corbeille" label={label} onClick={press} disabled={busy} />;
  return (
    <Button tone={asked ? "danger" : "nu"} icon={asked ? undefined : "corbeille"} onClick={press} busy={busy} aria-live="polite">
      {asked ? "Confirmer" : label}
    </Button>
  );
}

/** Runs a server action, and keeps what it answered. */
export function useAct() {
  const [busy, start] = useTransition();
  const [last, setLast] = useState<Outcome | null>(null);
  const run = (work: () => Promise<Outcome>, done?: (o: Outcome) => void) =>
    start(async () => {
      setLast(null);
      try {
        const o = await work();
        setLast(o);
        if (o.ok) done?.(o);
      } catch (e) {
        unstable_rethrow(e);
        setLast({ ok: false, error: "Pas de réponse. Vérifie ta connexion et réessaie." });
      }
    });
  return { busy, run, error: last && !last.ok ? last.error : null, said: last?.ok ? last.say : null, clear: () => setLast(null) };
}

/** Something was slow to answer: the page looks again by itself, a few times. `seen` is what a new look renews. */
export function useLate(late: boolean, seen: unknown) {
  const router = useRouter();
  const looks = useRef(0);
  useEffect(() => {
    if (!late) looks.current = 0;
    if (!late || looks.current >= 4) return;
    const timer = setTimeout(() => {
      looks.current++;
      router.refresh();
    }, 5000);
    return () => clearTimeout(timer);
  }, [late, seen, router]);
}

export function Problem({ children }: { children: React.ReactNode }) {
  return children ? (
    <p role="alert" className="text-sm text-braise">
      {children}
    </p>
  ) : null;
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-sm text-brume">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-[0.8125rem] leading-snug text-brume">{hint}</span>}
    </label>
  );
}

/** `name` replaces the visible label when the context already gives it. */
export function Switch({ label, name, hint, checked, onChange, disabled }: { label?: string; name?: string; hint?: React.ReactNode; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-start justify-between gap-6 py-3">
      {label && (
        <span>
          <span className="block">{label}</span>
          {hint && <span className="mt-0.5 block text-[0.8125rem] leading-snug text-brume">{hint}</span>}
        </span>
      )}
      <input
        type="checkbox"
        role="switch"
        aria-label={name}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="relative mt-0.5 h-6 w-10 shrink-0 appearance-none rounded-full border border-trait-fort transition-colors before:absolute before:top-[3px] before:left-[3px] before:size-4 before:rounded-full before:bg-brume before:transition-transform checked:border-glace checked:bg-glace/20 checked:before:translate-x-4 checked:before:bg-glace disabled:opacity-40"
      />
    </label>
  );
}

export function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm text-brume">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <label
            key={o.value}
            className="flex min-h-10 items-center rounded-[10px] border border-trait px-3.5 text-[0.9375rem] text-brume transition-colors hover:text-encre has-checked:border-glace has-checked:text-glace has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-glace"
          >
            <input type="radio" name={name} className="sr-only" checked={o.value === value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A window: from the bottom on a phone, in the middle on a computer. */
export function Sheet({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const d = box.current!;
    if (!d.open) d.showModal();
    const closed = () => close.current();
    d.addEventListener("close", closed);
    return () => d.removeEventListener("close", closed);
  }, []);
  return (
    <dialog
      ref={box}
      onClick={(e) => e.target === e.currentTarget && box.current?.close()}
      aria-label={title}
      className={`mt-auto mb-0 max-h-[88dvh] w-full max-w-full overflow-hidden rounded-t-2xl border border-trait bg-nuit-2 backdrop:bg-black/60 open:flex open:animate-monter sm:m-auto sm:rounded-2xl ${wide ? "sm:max-w-3xl" : "sm:max-w-xl"}`}
    >
      <div className="flex min-h-0 w-full flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-trait py-2 pr-2 pl-5">
          <h2 className="truncate font-medium">{title}</h2>
          <IconButton icon="fermer" label="Fermer" onClick={() => box.current?.close()} />
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </dialog>
  );
}

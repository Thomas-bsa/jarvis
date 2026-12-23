/** The frame of every page but the console. */
export function Page({ title, note, action, children }: { title: React.ReactNode; note?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(10rem+env(safe-area-inset-bottom))] lg:px-10 lg:pt-10 lg:pb-28">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-serif text-[2rem] leading-tight first-letter:uppercase lg:text-[2.5rem]">{title}</h1>
          {note && <p className="mt-1 text-brume first-letter:uppercase">{note}</p>}
        </div>
        {action && <div className="shrink-0 pt-1">{action}</div>}
      </header>
      {children}
    </main>
  );
}

/** A part of a page, with its name and a line that explains it. */
export function Section({ id, title, note, action, children, className = "" }: { id?: string; title: string; note?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={`scroll-mt-6 ${className}`}>
      <div className="flex min-h-10 items-center justify-between gap-4">
        <h2 className="font-serif text-xl">{title}</h2>
        {action}
      </div>
      {note && <p className="mt-0.5 max-w-prose text-[0.9375rem] text-brume">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export const Nothing = ({ children }: { children: React.ReactNode }) => <p className="max-w-prose py-3 text-[0.9375rem] text-brume">{children}</p>;

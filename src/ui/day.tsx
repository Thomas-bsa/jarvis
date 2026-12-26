"use client";

import Link from "next/link";
import { useState } from "react";
import { REPEAT_WORDS, addDays, clock, covers, dayOf, daysBetween, duration, hourOf, lastDay, longDay, minutesBetween, nearDay, noAnswer, originOf, weekdayName } from "@/core/time";
import type { AgendaEvent, Day, Local, Occurrence, Repeat } from "@/core/types";
import { EventForm, GoogleEvent, ReminderForm, type Places } from "./agenda-forms";
import { Icon } from "./icons";
import { Button, Sheet, useLate } from "./kit";
import { Lists, type Entry } from "./lists";
import { Nothing, Page, Section } from "./page";

interface Ring {
  id: string;
  text: string;
  at: Local;
  repeat: Repeat;
}

export interface DayPageProps {
  now: Local;
  day: Day;
  monday: Day;
  items: Occurrence[];
  reminders: Ring[];
  /** The events themselves, to change them. */
  events: Record<string, AgendaEvent>;
  entries: Entry[];
  silent: string[];
  /** Set when Google Agenda is linked. */
  places: Places | null;
  /** What was measured that day, in one line. */
  health: string;
}

type Open = { what: "event"; occurrence: Occurrence | null } | { what: "reminder"; reminder: Ring | null } | null;

export function DayPage({ now, day, monday, items, reminders, events, entries, silent, places, health }: DayPageProps) {
  const [open, setOpen] = useState<Open>(null);
  useLate(silent.length > 0, silent);
  const today = dayOf(now);
  const near = Math.abs(daysBetween(today, day)) <= 2 && day >= addDays(today, -1);
  const close = () => setOpen(null);

  return (
    <Page
      title={nearDay(day, today)}
      note={near ? longDay(day, today) : undefined}
      action={
        <div className="flex gap-2">
          <Button icon="cloche" onClick={() => setOpen({ what: "reminder", reminder: null })} className="max-sm:!px-3" aria-label="Nouveau rappel">
            <span className="max-sm:hidden">Rappel</span>
          </Button>
          <Button tone="plein" icon="plus" onClick={() => setOpen({ what: "event", occurrence: null })} className="max-sm:!px-3" aria-label="Nouvel événement">
            <span className="max-sm:hidden">Événement</span>
          </Button>
        </div>
      }
    >
      <Week monday={monday} day={day} today={today} items={items} />

      {health && (
        <Link href="/sante" className="mt-4 flex min-h-11 items-center gap-3 rounded-xl border border-trait px-4 text-[0.9375rem] text-brume transition-colors hover:border-trait-fort hover:text-encre">
          <Icon name="sante" className="size-5 text-glace" />
          <span className="flex min-w-0 flex-1 flex-wrap gap-x-5 py-2">
            {health.split(" · ").map((measure) => (
              <span key={measure}>{measure}</span>
            ))}
          </span>
          <Icon name="droite" className="size-4" />
        </Link>
      )}

      <div className="mt-8 grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section aria-label="Agenda">
          <Timeline
            now={now}
            day={day}
            items={items.filter((o) => covers(o, day))}
            reminders={reminders.filter((r) => dayOf(r.at) === day)}
            silent={silent}
            onEvent={(occurrence) => setOpen({ what: "event", occurrence })}
            onReminder={(reminder) => setOpen({ what: "reminder", reminder })}
          />
        </section>
        <Section title="Listes">
          <Lists entries={entries} today={today} />
        </Section>
      </div>

      {open?.what === "event" && (
        <Sheet title={!open.occurrence ? "Nouvel événement" : open.occurrence.calendar ? open.occurrence.title : "Modifier l'événement"} onClose={close}>
          {open.occurrence?.google ? (
            <GoogleEvent google={open.occurrence.google} day={dayOf(open.occurrence.start)} onDone={close} />
          ) : open.occurrence?.calendar ? (
            <Linked o={open.occurrence} today={today} />
          ) : (
            <EventForm id={open.occurrence?.id ?? null} event={open.occurrence ? events[open.occurrence.id] : undefined} day={open.occurrence ? dayOf(open.occurrence.start) : day} now={now} places={places} onDone={close} />
          )}
        </Sheet>
      )}
      {open?.what === "reminder" && (
        <Sheet title={open.reminder ? "Modifier le rappel" : "Nouveau rappel"} onClose={close}>
          <ReminderForm id={open.reminder?.id ?? null} reminder={open.reminder ?? undefined} day={day} now={now} onDone={close} />
        </Sheet>
      )}
    </Page>
  );
}

/** Seven days at a glance: each mark is an appointment. */
function Week({ monday, day, today, items }: { monday: Day; day: Day; today: Day; items: Occurrence[] }) {
  const to = (d: Day) => (d === today ? "/journee" : `/journee?jour=${d}`);
  const arrow = "grid min-h-16 w-9 shrink-0 place-items-center text-brume hover:text-encre";
  return (
    <nav aria-label="Semaine" className="mt-6 -mx-2 flex items-stretch lg:mx-0">
      <Link href={to(addDays(day, -7))} scroll={false} aria-label="Semaine précédente" className={arrow}>
        <Icon name="gauche" />
      </Link>
      <ul className="grid flex-1 grid-cols-7">
        {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((d) => {
          const count = items.filter((o) => covers(o, d)).length;
          return (
            <li key={d}>
              <Link
                href={to(d)}
                scroll={false}
                aria-current={d === day ? "date" : undefined}
                aria-label={`${longDay(d, today)}, ${count ? `${count} à l'agenda` : "rien à l'agenda"}`}
                className="flex min-h-16 flex-col items-center gap-1 rounded-xl border border-transparent py-2 text-brume transition-colors hover:text-encre aria-[current]:border-trait-fort aria-[current]:bg-nuit-3/60 aria-[current]:text-encre"
              >
                <span className="text-[0.75rem]">{weekdayName(d).slice(0, 3)}</span>
                <span className={`text-lg leading-none tabular-nums ${d === today ? "font-medium text-glace" : ""}`}>{Number(d.slice(8))}</span>
                <span className="flex h-1 gap-0.5" aria-hidden>
                  {Array.from({ length: Math.min(count, 4) }, (_, k) => (
                    <span key={k} className="h-1 w-1.5 rounded-full bg-glace/70" />
                  ))}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link href={to(addDays(day, 7))} scroll={false} aria-label="Semaine suivante" className={arrow}>
        <Icon name="droite" />
      </Link>
    </nav>
  );
}

type Moment = { at: Local; node: React.ReactNode };

/** The day from top to bottom, with a mark at the present moment. */
function Timeline({ now, day, items, reminders, silent, onEvent, onReminder }: {
  now: Local;
  day: Day;
  items: Occurrence[];
  reminders: Ring[];
  silent: string[];
  onEvent: (o: Occurrence) => void;
  onReminder: (r: Ring) => void;
}) {
  const whole = items.filter((o) => o.allDay);
  const timed = items.filter((o) => !o.allDay);
  const missing = silent.length > 0 && <p className="mt-4 text-sm text-braise">{noAnswer(silent)}.</p>;
  if (!items.length && !reminders.length) {
    return missing || <Nothing>Rien de prévu. Ajoute un événement, ou dis-le à Delta : « Ajoute un dîner avec Lina vendredi à 20 heures ».</Nothing>;
  }

  const moments: Moment[] = [
    ...timed.map((o) => ({
      at: o.start < `${day}T00:00` ? `${day}T00:00` : o.start,
      node: <Row key={`${o.id}${o.start}`} o={o} past={(o.end ?? o.start) <= now} running={o.start <= now && (o.end ?? o.start) > now} onOpen={() => onEvent(o)} />,
    })),
    ...reminders.map((r) => ({
      at: r.at,
      node: (
        <li key={`${r.id}${r.at}`}>
          <button type="button" onClick={() => onReminder(r)} className={`group grid w-full grid-cols-[4.25rem_1fr] items-baseline gap-3 rounded-lg py-2 text-left ${r.at <= now ? "opacity-50" : ""}`}>
            <span className="releve text-brume">{clock(hourOf(r.at))}</span>
            <span className="flex items-baseline gap-2 group-hover:text-glace">
              <Icon name="cloche" className="size-4 translate-y-0.5 text-ambre" />
              <span>
                {r.text}
                {r.repeat !== "jamais" && <span className="text-sm text-brume">, {REPEAT_WORDS[r.repeat]}</span>}
              </span>
            </span>
          </button>
        </li>
      ),
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const next = dayOf(now) === day ? moments.findIndex((m) => m.at > now) : -1;
  const mark = dayOf(now) === day && (
    <li key="now" aria-label={`Maintenant, ${clock(hourOf(now))}`} className="grid grid-cols-[4.25rem_1fr] items-center gap-3 py-1">
      <span className="releve text-glace">{clock(hourOf(now))}</span>
      <span className="h-px bg-gradient-to-r from-glace/70 to-transparent" />
    </li>
  );

  return (
    <>
      {whole.length > 0 && (
        <ul className="mb-3 space-y-1.5">
          {whole.map((o) => (
            <li key={`${o.id}${o.start}`}>
              <button type="button" onClick={() => onEvent(o)} className="w-full rounded-lg bg-glace/8 px-4 py-2.5 text-left hover:bg-glace/14">
                {o.title}
                <span className="block text-[0.8125rem] text-brume">
                  {lastDay(o) > dayOf(o.start) ? `du ${longDay(dayOf(o.start))} au ${longDay(lastDay(o))}` : "toute la journée"}
                  {originOf(o) && `, ${originOf(o)}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <ol>
        {moments.map((m, i) => (i === next ? [mark, m.node] : m.node))}
        {next === -1 && mark}
      </ol>
      {missing}
    </>
  );
}

function Row({ o, past, running, onOpen }: { o: Occurrence; past: boolean; running: boolean; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className={`group grid w-full grid-cols-[4.25rem_1fr] items-start gap-3 rounded-lg py-2 text-left ${past ? "opacity-50" : ""}`}>
        <span className="releve pt-1 text-brume">
          {clock(hourOf(o.start))}
          {o.end && <span className="block opacity-70">{clock(hourOf(o.end))}</span>}
        </span>
        <span className={`border-l-2 pl-3.5 ${running ? "border-glace" : "border-trait-fort group-hover:border-glace/70"}`}>
          <span className="block leading-snug font-medium">{o.title}</span>
          <span className="block text-sm text-brume">
            {[o.place, o.end && duration(minutesBetween(o.start, o.end)), REPEAT_WORDS[o.repeat], originOf(o)].filter(Boolean).join(", ") || " "}
          </span>
        </span>
      </button>
    </li>
  );
}

/** An event read from another calendar cannot be changed here. */
function Linked({ o, today }: { o: Occurrence; today: Day }) {
  return (
    <div className="space-y-2">
      <p className="first-letter:uppercase">
        {nearDay(dayOf(o.start), today)}
        {!o.allDay && `, de ${clock(hourOf(o.start))}${o.end ? ` à ${clock(hourOf(o.end))}` : ""}`}
      </p>
      {o.place && (
        <p className="flex items-center gap-2 text-brume">
          <Icon name="lieu" /> {o.place}
        </p>
      )}
      <p className="pt-2 text-sm text-brume">Vient de l&apos;agenda relié « {o.calendar} » : il se modifie dans son application d&apos;origine.</p>
    </div>
  );
}

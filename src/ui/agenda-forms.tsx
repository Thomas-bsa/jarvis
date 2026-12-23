"use client";

import { useState } from "react";
import { addMinutes, dayOf, hourOf, longDay, minutesBetween } from "@/core/time";
import type { AgendaEvent, Day, Local, Repeat } from "@/core/types";
import { deleteEvent, deleteReminder, saveEvent, saveReminder } from "@/server/actions/agenda";
import { Button, Field, Problem, Remove, Switch, useAct } from "./kit";

const REPEAT_OPTIONS: [Repeat, string][] = [
  ["jamais", "Jamais"],
  ["jour", "Tous les jours"],
  ["ouvres", "Du lundi au vendredi"],
  ["semaine", "Chaque semaine"],
  ["mois", "Chaque mois"],
  ["an", "Chaque année"],
];

function RepeatField({ value, onChange }: { value: Repeat; onChange: (r: Repeat) => void }) {
  return (
    <Field label="Se répète">
      <select value={value} onChange={(e) => onChange(e.target.value as Repeat)} className="champ">
        {REPEAT_OPTIONS.map(([v, label]) => (
          <option key={v} value={v} className="bg-nuit-3">
            {label}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** The next round hour of that day, or nine o'clock for another day. */
const firstHour = (day: Day, now: Local): Local => (dayOf(now) === day && hourOf(now) < "22" ? `${addMinutes(now, 60).slice(0, 13)}:00` : `${day}T09:00`);

export function EventForm({ id, event, day, now, onDone }: { id: string | null; event?: AgendaEvent; day: Day; now: Local; onDone: () => void }) {
  const [e, setE] = useState<Omit<AgendaEvent, "except">>(() => {
    if (event) return event;
    const start = firstHour(day, now);
    return { title: "", start, end: addMinutes(start, 60), allDay: false, place: "", notes: "", repeat: "jamais" };
  });
  const { run, busy, error } = useAct();
  const change = (c: Partial<AgendaEvent>) => setE((x) => ({ ...x, ...c }));
  const series = Boolean(event && event.repeat !== "jamais");

  // Moving the start moves the end with it.
  const moveStart = (start: Local) => change({ start, end: e.end && start ? addMinutes(start, Math.max(0, minutesBetween(e.start, e.end))) : e.end });

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        const { title, start, end, allDay, place, notes, repeat } = e;
        run(() => saveEvent(id, { title, start, end, allDay, place, notes, repeat }), onDone);
      }}
    >
      {series && dayOf(e.start) !== day && <p className="text-sm text-brume">Cet événement se répète depuis le {longDay(dayOf(event!.start), day)}. Tes changements valent pour toute la série.</p>}
      <Field label="Titre">
        <input value={e.title} onChange={(x) => change({ title: x.target.value })} required maxLength={120} autoFocus={!id} className="champ" />
      </Field>
      <Switch label="Toute la journée" checked={e.allDay} onChange={(allDay) => change({ allDay })} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {e.allDay ? (
          <>
            <Field label="Du">
              <input type="date" value={dayOf(e.start)} required onChange={(x) => x.target.value && moveStart(`${x.target.value}T00:00`)} className="champ" />
            </Field>
            <Field label="Au">
              <input type="date" value={dayOf(e.end ?? e.start)} min={dayOf(e.start)} onChange={(x) => change({ end: x.target.value ? `${x.target.value}T23:59` : null })} className="champ" />
            </Field>
          </>
        ) : (
          <>
            <Field label="Début">
              <input type="datetime-local" value={e.start} required onChange={(x) => x.target.value && moveStart(x.target.value.slice(0, 16))} className="champ" />
            </Field>
            <Field label="Fin">
              <input type="datetime-local" value={e.end ?? ""} min={e.start} onChange={(x) => change({ end: x.target.value.slice(0, 16) || null })} className="champ" />
            </Field>
          </>
        )}
      </div>
      <Field label="Lieu">
        <input value={e.place} onChange={(x) => change({ place: x.target.value })} maxLength={120} className="champ" />
      </Field>
      <RepeatField value={e.repeat} onChange={(repeat) => change({ repeat })} />
      <Field label="Notes">
        <textarea value={e.notes} onChange={(x) => change({ notes: x.target.value })} rows={2} maxLength={1000} className="champ" />
      </Field>
      <Problem>{error}</Problem>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="submit" tone="plein" busy={busy}>
          Enregistrer
        </Button>
        {id && series && <Remove label={`Retirer le ${longDay(day)}`} busy={busy} onConfirm={() => run(() => deleteEvent(id, day), onDone)} />}
        {id && <Remove label={series ? "Supprimer la série" : "Supprimer"} busy={busy} onConfirm={() => run(() => deleteEvent(id, null), onDone)} />}
      </div>
    </form>
  );
}

export function ReminderForm({ id, reminder, day, now, onDone }: { id: string | null; reminder?: { text: string; at: Local; repeat: Repeat }; day: Day; now: Local; onDone: () => void }) {
  const [r, setR] = useState(() => (reminder ? { text: reminder.text, at: reminder.at, repeat: reminder.repeat } : { text: "", at: firstHour(day, now), repeat: "jamais" as Repeat }));
  const { run, busy, error } = useAct();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveReminder(id, r), onDone);
      }}
    >
      <Field label="Me rappeler de">
        <input value={r.text} onChange={(e) => setR({ ...r, text: e.target.value })} required maxLength={300} autoFocus={!id} className="champ" />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Quand">
          <input type="datetime-local" value={r.at} required onChange={(e) => e.target.value && setR({ ...r, at: e.target.value.slice(0, 16) })} className="champ" />
        </Field>
        <RepeatField value={r.repeat} onChange={(repeat) => setR({ ...r, repeat })} />
      </div>
      <Problem>{error}</Problem>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="submit" tone="plein" busy={busy}>
          Enregistrer
        </Button>
        {id && <Remove label="Supprimer" busy={busy} onConfirm={() => run(() => deleteReminder(id), onDone)} />}
      </div>
    </form>
  );
}

"use client";

import { useEffect, useState } from "react";
import { addMinutes, clock, dayOf, hourOf, longDay, minutesBetween } from "@/core/time";
import type { AgendaEvent, Cadence, Day, EventDraft, GoogleRef, Local, Repeat } from "@/core/types";
import { deleteEvent, deleteGoogleEvent, deleteReminder, saveEvent, saveGoogleEvent, saveReminder } from "@/server/actions/agenda";
import type { EventSheet } from "@/server/google/calendar";
import { Icon } from "./icons";
import { Button, Choice, Field, Problem, Remove, Switch, useAct } from "./kit";

const REPEAT_OPTIONS: [Repeat, string][] = [
  ["jamais", "Jamais"],
  ["jour", "Tous les jours"],
  ["ouvres", "Du lundi au vendredi"],
  ["semaine", "Chaque semaine"],
  ["mois", "Chaque mois"],
  ["an", "Chaque année"],
];

function RepeatField({ value, onChange }: { value: Cadence; onChange: (r: Repeat) => void }) {
  return (
    <Field label="Se répète">
      <select value={value} onChange={(e) => onChange(e.target.value as Repeat)} className="champ">
        {value === "autre" && (
          <option value="autre" className="bg-nuit-3">
            Selon sa propre règle
          </option>
        )}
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

/** What any event is made of, whatever agenda it lives in. */
function EventFields({ e, change, repeats = true, fresh = false }: { e: EventDraft; change: (c: Partial<EventDraft>) => void; repeats?: boolean; fresh?: boolean }) {
  // Moving the start moves the end with it.
  const moveStart = (start: Local) => change({ start, end: e.end && start ? addMinutes(start, Math.max(0, minutesBetween(e.start, e.end))) : e.end });
  return (
    <>
      <Field label="Titre">
        <input value={e.title} onChange={(x) => change({ title: x.target.value })} required maxLength={300} autoFocus={fresh} className="champ" />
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
        <input value={e.place} onChange={(x) => change({ place: x.target.value })} maxLength={300} className="champ" />
      </Field>
      {repeats && <RepeatField value={e.repeat} onChange={(repeat) => change({ repeat })} />}
      <Field label="Notes">
        <textarea value={e.notes} onChange={(x) => change({ notes: x.target.value })} rows={2} maxLength={8000} className="champ" />
      </Field>
    </>
  );
}

/** Where a new event can be written. */
export interface Places {
  list: { id: string; name: string }[];
  usual: string;
}

/** An event of Delta's own agenda, or a new one, wherever it goes. */
export function EventForm({ id, event, day, now, places, onDone }: { id: string | null; event?: AgendaEvent; day: Day; now: Local; places: Places | null; onDone: () => void }) {
  const [e, setE] = useState<EventDraft>(() => {
    if (event) return event;
    const start = firstHour(day, now);
    return { title: "", start, end: addMinutes(start, 60), allDay: false, place: "", notes: "", repeat: "jamais" };
  });
  const [where, setWhere] = useState(places?.usual ?? "");
  const { run, busy, error } = useAct();
  const series = Boolean(event && event.repeat !== "jamais");

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        const { title, start, end, allDay, place, notes, repeat } = e;
        run(() => saveEvent(id, { title, start, end, allDay, place, notes, repeat: repeat as Repeat }, where), onDone);
      }}
    >
      {series && dayOf(e.start) !== day && <p className="text-sm text-brume">Cet événement se répète depuis le {longDay(dayOf(event!.start), day)}. Tes changements valent pour toute la série.</p>}
      <EventFields e={e} change={(c) => setE((x) => ({ ...x, ...c }))} fresh={!id} />
      {!id && places && (
        <Field label="Dans">
          <select value={where} onChange={(x) => setWhere(x.target.value)} className="champ">
            {places.list.map((p) => (
              <option key={p.id} value={p.id} className="bg-nuit-3">
                {p.name}
              </option>
            ))}
            <option value="delta" className="bg-nuit-3">
              Delta seulement
            </option>
          </select>
        </Field>
      )}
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

// ---------- Google Agenda ----------

/** Read again at the moment it is opened: someone may have changed it since. */
export function GoogleEvent({ google, day, onDone }: { google: GoogleRef; day: Day; onDone: () => void }) {
  const [sheet, setSheet] = useState<EventSheet | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    fetch(`/api/agenda?${new URLSearchParams({ agenda: google.calendar, evenement: google.event })}`, { signal: stop.signal })
      .then(async (res) => {
        const data = (await res.json()) as EventSheet & { error?: string };
        if (res.ok) setSheet(data);
        else setError(data.error ?? "Google ne répond pas.");
      })
      .catch(() => stop.signal.aborted || setError("Pas de réponse. Vérifie ta connexion et réessaie."));
    return () => stop.abort();
  }, [google]);

  if (error) return <Problem>{error}</Problem>;
  if (!sheet) return <p className="animate-pouls text-brume">Je lis Google Agenda.</p>;
  return sheet.editable ? <GoogleForm google={google} sheet={sheet} day={day} onDone={onDone} /> : <GoogleCard sheet={sheet} day={day} />;
}

function GoogleForm({ google, sheet, day, onDone }: { google: GoogleRef; sheet: EventSheet; day: Day; onDone: () => void }) {
  const [reach, setReach] = useState<"jour" | "serie">("jour");
  const [drafts, setDrafts] = useState({ jour: sheet.one, serie: sheet.series ?? sheet.one });
  const [notify, setNotify] = useState(false);
  const { run, busy, error } = useAct();
  const all = reach === "serie" && Boolean(google.series);
  const before = all ? sheet.series! : sheet.one;
  const e = drafts[reach];
  const target = all ? google.series! : google.event;

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        const change = touched(before, e);
        if (Object.keys(change).length) run(() => saveGoogleEvent(google.calendar, target, all, change, notify), onDone);
        else onDone();
      }}
    >
      {sheet.series && (
        <>
          <Choice
            label="Changer"
            value={reach}
            options={[
              { value: "jour", label: "ce jour-là" },
              { value: "serie", label: "toute la série" },
            ]}
            onChange={setReach}
          />
          {all && dayOf(e.start) !== day && <p className="text-sm text-brume">La série a commencé le {longDay(dayOf(sheet.series.start), day)}.</p>}
        </>
      )}
      <EventFields e={e} change={(c) => setDrafts((d) => ({ ...d, [reach]: { ...d[reach], ...c } }))} repeats={all || !google.series} />
      <Guests sheet={sheet} />
      {sheet.guests.length > 0 && <Switch label="Prévenir les invités" hint="Google leur envoie un e-mail si tu changes ou supprimes ce rendez-vous." checked={notify} onChange={setNotify} />}
      <Ways sheet={sheet} />
      <Problem>{error}</Problem>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="submit" tone="plein" busy={busy}>
          Enregistrer
        </Button>
        <Remove
          key={reach}
          label={all ? "Supprimer la série" : google.series ? `Retirer le ${longDay(day)}` : "Supprimer"}
          busy={busy}
          onConfirm={() => run(() => deleteGoogleEvent(google.calendar, target, notify), onDone)}
        />
      </div>
    </form>
  );
}

function touched(a: EventDraft, b: EventDraft): Partial<EventDraft> {
  const out: Partial<EventDraft> = {};
  if (a.title !== b.title) out.title = b.title;
  if (a.place !== b.place) out.place = b.place;
  if (a.notes !== b.notes) out.notes = b.notes;
  if (a.repeat !== b.repeat) out.repeat = b.repeat;
  if (a.start !== b.start || a.end !== b.end || a.allDay !== b.allDay) Object.assign(out, { start: b.start, end: b.end, allDay: b.allDay });
  return out;
}

/** An invitation, or an event of a calendar that can only be read. */
function GoogleCard({ sheet, day }: { sheet: EventSheet; day: Day }) {
  const { one: e } = sheet;
  return (
    <div className="space-y-3">
      <p className="first-letter:uppercase">
        {longDay(dayOf(e.start), day)}
        {!e.allDay && `, de ${clock(hourOf(e.start))}${e.end ? ` à ${clock(hourOf(e.end))}` : ""}`}
      </p>
      {e.place && (
        <p className="flex items-center gap-2 text-brume">
          <Icon name="lieu" /> {e.place}
        </p>
      )}
      {e.notes && <p className="max-h-60 overflow-y-auto text-[0.9375rem] whitespace-pre-wrap text-brume">{e.notes}</p>}
      <Guests sheet={sheet} />
      <Ways sheet={sheet} />
      <p className="pt-2 text-sm text-brume">
        {sheet.organizer ? `${sheet.organizer} organise ce rendez-vous. Il se change dans Google Agenda.` : `Delta peut lire l'agenda « ${sheet.calendar} », mais pas y écrire.`}
      </p>
    </div>
  );
}

function Guests({ sheet }: { sheet: EventSheet }) {
  if (!sheet.guests.length) return null;
  return (
    <div className="text-[0.9375rem]">
      <p className="text-sm text-brume">Avec</p>
      <ul className="mt-1 max-h-32 overflow-y-auto">
        {sheet.guests.map((g, i) => (
          <li key={i}>
            {g.name} <span className="text-brume">{g.answer}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Ways({ sheet }: { sheet: EventSheet }) {
  const way = "inline-flex items-center gap-1.5 text-glace hover:underline";
  return (
    <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {sheet.call && (
        <a href={sheet.call} target="_blank" rel="noreferrer" className={way}>
          Rejoindre l&apos;appel <Icon name="dehors" className="size-4" />
        </a>
      )}
      {sheet.link && (
        <a href={sheet.link} target="_blank" rel="noreferrer" className={way}>
          Ouvrir dans Google Agenda <Icon name="dehors" className="size-4" />
        </a>
      )}
    </p>
  );
}

// ---------- Reminders ----------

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

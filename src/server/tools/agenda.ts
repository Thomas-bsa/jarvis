import "server-only";
import { clip, find, list as join } from "@/core/text";
import {
  REPEAT_WORDS, addDays, addMinutes, clock, dayOf, daysBetween, duration, hourOf, longDay, minutesBetween,
  nearDay, nextTime, now, occurrences, parseLocal, sortOccurrences,
} from "@/core/time";
import { REPEATS, type AgendaEvent, type Day, type Local, type NewPanel, type Occurrence, type Profile, type Repeat } from "@/core/types";
import { db, newId, type Doc } from "../db";
import { calendarOccurrences } from "../sources/ics";
import { soundCheck } from "../readiness";
import { bool, choice, flag, int, no, num, oneOf, str, text, yes, type Tool } from "./kit";

// ---------- Reading ----------

/** Delta's own events and the linked calendars, together. */
export async function agendaBetween(from: Day, to: Day, profile: Profile): Promise<{ items: Occurrence[]; silent: string[] }> {
  const { event, calendar } = await db.several("event", "calendar");
  const silent: string[] = [];
  const linked = await Promise.all(
    calendar.map((c) =>
      calendarOccurrences(c, from, to, profile.city.tz).catch(() => {
        silent.push(c.name);
        return [];
      })
    )
  );
  return { items: sortOccurrences([...occurrences(event, from, to), ...linked.flat()]), silent };
}

/** Countdowns are left out unless asked for: they already show on screen. */
export async function remindersBetween(from: Local, to: Local, timers = false) {
  const out: { id: string; text: string; at: Local; repeat: Repeat }[] = [];
  for (const r of await db.all("reminder")) {
    if ((r.sent && r.repeat === "jamais") || (r.timer && !timers)) continue;
    for (let at: Local | null = r.at; at && at <= to; at = nextTime(r.at, r.repeat, at)) {
      if (at >= from) out.push({ id: r.id, text: r.text, at, repeat: r.repeat });
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

const hours = (o: { start: Local; end: Local | null; allDay: boolean }) =>
  o.allDay ? "toute la journée" : o.end ? `${clock(hourOf(o.start))} à ${clock(hourOf(o.end))}` : clock(hourOf(o.start));

export const sayOccurrence = (o: Occurrence) => `${hours(o)} : ${o.title}${o.place ? ` (${o.place})` : ""}${o.calendar ? ` [${o.calendar}]` : ""}`;

/** The agenda in words, day by day. */
export function sayAgenda(items: Occurrence[], from: Day, to: Day, today: Day): string {
  const lines: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const here = items.filter((o) => dayOf(o.start) <= day && dayOf(o.end ?? o.start) >= day);
    if (here.length) lines.push(`${nearDay(day, today)}${daysBetween(today, day) < 3 ? ` (${longDay(day)})` : ""} — ${here.map(sayOccurrence).join(" ; ")}`);
  }
  return lines.join("\n");
}

const dayPanel = async (day: Day, profile: Profile): Promise<NewPanel> => {
  const [{ items }, reminders] = await Promise.all([agendaBetween(day, day, profile), remindersBetween(`${day}T00:00`, `${day}T23:59`)]);
  return { kind: "agenda", title: longDay(day), from: day, to: day, items, reminders };
};

// ---------- Finding an event by name ----------

type Found = { event: Doc<"event">; day: Day } | { linked: Occurrence } | null;

async function findEvent(name: string, day: Day | null, profile: Profile): Promise<Found> {
  const today = dayOf(now(profile.city.tz));
  const events = await db.all("event");
  const [from, to] = day ? [day, day] : [today, addDays(today, 370)];
  const mine = occurrences(events, from, to);
  const hit = find(mine, name, (o) => o.title) ?? (day ? null : find(occurrences(events, addDays(today, -60), today).reverse(), name, (o) => o.title));
  if (hit) return { event: events.find((e) => e.id === hit.id)!, day: dayOf(hit.start) };
  const { items } = await agendaBetween(from, day ?? addDays(today, 60), profile);
  const linked = find(items.filter((o) => o.calendar), name, (o) => o.title);
  return linked ? { linked } : null;
}

const notMine = (o: Occurrence) =>
  no(`« ${o.title} » vient de l'agenda connecté « ${o.calendar} » : je peux le lire, mais il se modifie dans l'application d'origine.`);

const WHEN = "date et heure locales AAAA-MM-JJTHH:MM";

export const agendaTools: Tool[] = [
  {
    name: "agenda_consulter",
    about: "Lit l'agenda et les rappels d'une période et les affiche.",
    args: { du: text("AAAA-MM-JJ, aujourd'hui par défaut"), au: text("AAAA-MM-JJ, sept jours plus tard par défaut") },
    async run(args, { profile }) {
      const today = dayOf(now(profile.city.tz));
      const from = dayOf(parseLocal(args.du) ?? `${today}T00:00`);
      const wanted = dayOf(parseLocal(args.au) ?? `${args.du ? from : addDays(from, 6)}T00:00`);
      const to = wanted < from ? from : wanted > addDays(from, 61) ? addDays(from, 61) : wanted;
      const [{ items, silent }, reminders] = await Promise.all([agendaBetween(from, to, profile), remindersBetween(`${from}T00:00`, `${to}T23:59`)]);
      const parts = [
        items.length ? sayAgenda(items, from, to, today) : `Rien de prévu ${from === to ? nearDay(from, today) : `du ${longDay(from)} au ${longDay(to)}`}.`,
        reminders.length ? `Rappels : ${reminders.map((r) => `${nearDay(dayOf(r.at), today)} à ${clock(hourOf(r.at))}, ${r.text}`).join(" ; ")}` : "",
        silent.length ? `(Agenda injoignable : ${join(silent)}.)` : "",
      ];
      return yes(parts.filter(Boolean).join("\n"), {
        panel: { kind: "agenda", title: from === to ? longDay(from) : `Du ${longDay(from)} au ${longDay(to)}`, from, to, items, reminders },
      });
    },
  },
  {
    name: "agenda_ajouter",
    about: "Ajoute un événement à l'agenda. Pour un simple « rappelle-moi », préfère rappel_creer.",
    args: {
      titre: text("titre court"),
      debut: text(`${WHEN}, ou AAAA-MM-JJ pour une journée entière`),
      fin: text(WHEN),
      lieu: text("lieu"),
      notes: text("détails utiles"),
      repetition: choice(REPEATS, "série ; « ouvres » = du lundi au vendredi"),
    },
    required: ["titre", "debut"],
    async run(args, { profile }) {
      const title = str(args.titre, 120);
      const start = parseLocal(args.debut);
      if (!title || !start) return no("Il me faut un titre et une date au format AAAA-MM-JJTHH:MM.");
      const allDay = !/\d[T ]\d/.test(str(args.debut));
      let end = parseLocal(args.fin, "23:59");
      if (end && end <= start) end = null;
      const event: AgendaEvent = {
        title,
        start,
        end: end ?? (allDay ? null : addMinutes(start, 60)),
        allDay,
        place: str(args.lieu, 120),
        notes: str(args.notes, 1000),
        repeat: oneOf(args.repetition, REPEATS, "jamais"),
        except: [],
      };
      const day = dayOf(start);
      const { items } = await agendaBetween(day, day, profile);
      const clash = allDay ? [] : items.filter((o) => !o.allDay && o.start < event.end! && (o.end ?? addMinutes(o.start, 30)) > event.start);
      if (items.some((o) => o.title === title && o.start === start)) return yes("C'est déjà dans l'agenda, je n'ai rien ajouté.");
      await db.add("event", event);
      const today = dayOf(now(profile.city.tz));
      return yes(
        `Ajouté : ${title}, ${nearDay(day, today)}${allDay ? "" : ` de ${clock(hourOf(event.start))} à ${clock(hourOf(event.end!))}`}` +
          `${event.repeat === "jamais" ? "" : `, ${REPEAT_WORDS[event.repeat]}`}.` +
          (clash.length ? ` Attention, cela chevauche ${join(clash.map((o) => `« ${o.title} » (${hours(o)})`))}.` : "") +
          (start < now(profile.city.tz) && event.repeat === "jamais" ? " Note : cette date est déjà passée." : ""),
        { panel: await dayPanel(day, profile), changed: true }
      );
    },
  },
  {
    name: "agenda_modifier",
    about: "Déplace ou corrige un événement de l'agenda.",
    args: {
      evenement: text("titre actuel, même approximatif"),
      date: text("AAAA-MM-JJ : le jour concerné. Pour une série, ne change que ce jour-là"),
      debut: text(`nouveau début, ${WHEN}`),
      fin: text(`nouvelle fin, ${WHEN}`),
      titre: text("nouveau titre"),
      lieu: text("nouveau lieu"),
    },
    required: ["evenement"],
    async run(args, { profile }) {
      const only = parseLocal(args.date);
      const found = await findEvent(str(args.evenement), only ? dayOf(only) : null, profile);
      if (!found) return no("Je ne trouve pas cet événement dans l'agenda.");
      if ("linked" in found) return notMine(found.linked);
      const { event, day } = found;
      const single = event.repeat !== "jamais" && only !== null;
      const oldStart = single ? `${day}T${hourOf(event.start)}` : event.start;
      const length = event.end ? minutesBetween(event.start, event.end) : 60;
      const start = parseLocal(args.debut, hourOf(oldStart)) ?? oldStart;
      const end = parseLocal(args.fin, "23:59") ?? (event.end ? addMinutes(start, length) : null);
      if (end && end <= start) return no("La fin serait avant le début.");
      const change: AgendaEvent = {
        title: str(args.titre, 120) || event.title,
        start,
        end,
        allDay: event.allDay && !/\d[T ]\d/.test(str(args.debut)),
        place: str(args.lieu, 120) || event.place,
        notes: event.notes,
        repeat: single ? "jamais" : event.repeat,
        except: single ? [] : event.except,
      };
      if (single) {
        await db.patch("event", event.id, { except: [...event.except, day] });
        await db.add("event", change);
      } else await db.put("event", event.id, change);
      const today = dayOf(now(profile.city.tz));
      return yes(`C'est modifié : ${change.title}, ${nearDay(dayOf(start), today)}, ${hours(change)}.`, {
        panel: await dayPanel(dayOf(start), profile),
        changed: true,
      });
    },
  },
  {
    name: "agenda_supprimer",
    about: "Retire un événement de l'agenda.",
    args: {
      evenement: text("titre, même approximatif"),
      date: text("AAAA-MM-JJ : le jour concerné"),
      toute_la_serie: flag("vrai pour effacer toutes les répétitions"),
    },
    required: ["evenement"],
    async run(args, { profile }) {
      const only = parseLocal(args.date);
      const found = await findEvent(str(args.evenement), only ? dayOf(only) : null, profile);
      if (!found) return no("Je ne trouve pas cet événement dans l'agenda.");
      if ("linked" in found) return notMine(found.linked);
      const { event, day } = found;
      const today = dayOf(now(profile.city.tz));
      if (event.repeat !== "jamais" && !bool(args.toute_la_serie)) {
        await db.patch("event", event.id, { except: [...event.except, day] });
        return yes(`« ${event.title} » est retiré ${nearDay(day, today)} seulement ; la série continue.`, { changed: true });
      }
      await db.remove("event", event.id);
      return yes(`« ${event.title} » (${nearDay(day, today)}) est supprimé.`, { changed: true });
    },
  },
  {
    name: "rappel_creer",
    about: "Programme une notification à une heure donnée.",
    args: {
      texte: text("ce qu'il faut rappeler"),
      quand: text(WHEN),
      dans_minutes: num("ou bien : dans combien de minutes"),
      repetition: choice(REPEATS, "« ouvres » = du lundi au vendredi"),
    },
    required: ["texte"],
    async run(args, { profile }) {
      const what = str(args.texte, 300);
      const current = now(profile.city.tz);
      const minutes = int(args.dans_minutes);
      let at = minutes !== null && minutes > 0 ? addMinutes(current, Math.round(minutes)) : parseLocal(args.quand, "09:00");
      if (!what || !at) return no("Il me faut le texte du rappel et son heure (AAAA-MM-JJTHH:MM).");
      const repeat = oneOf(args.repetition, REPEATS, "jamais");
      if (at <= current) {
        const next = nextTime(at, repeat, current);
        if (!next) return no(`${clock(hourOf(at))} ${nearDay(dayOf(at), dayOf(current))} est déjà passé. Demande quelle heure convient.`);
        at = next;
      }
      await db.put("reminder", newId(), { text: what, at, repeat, sent: null });
      const day = nearDay(dayOf(at), dayOf(current));
      const wait = minutesBetween(current, at);
      return yes(
        `Rappel programmé ${day} à ${clock(hourOf(at))}${wait < 180 ? ` (dans ${duration(wait)})` : ""}${repeat === "jamais" ? "" : `, ${REPEAT_WORDS[repeat]}`} : ${what}.${await soundCheck()}`,
        { changed: true }
      );
    },
  },
  {
    name: "rappel_annuler",
    about: "Annule un rappel programmé.",
    args: { texte: text("le rappel, même approximatif") },
    required: ["texte"],
    async run(args) {
      const pending = (await db.all("reminder")).filter((r) => !r.sent || r.repeat !== "jamais");
      const r = find(pending, str(args.texte), (x) => x.text);
      if (!r) return no(pending.length ? `Je ne trouve pas ce rappel. En attente : ${pending.map((x) => clip(x.text, 60)).join(" ; ")}.` : "Aucun rappel n'est programmé.");
      await db.remove("reminder", r.id);
      return yes(`Rappel annulé : ${r.text}.`, { changed: true });
    },
  },
];

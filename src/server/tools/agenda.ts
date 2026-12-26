import "server-only";
import { clip, find, list as join } from "@/core/text";
import { REPEAT_WORDS, addDays, addMinutes, clock, dayOf, duration, hourOf, lastDay, longDay, minutesBetween, nearDay, nextTime, noAnswer, now, parseLocal, sortOccurrences } from "@/core/time";
import { REPEATS, type Day, type EventDraft, type NewPanel, type Occurrence, type Profile, type Repeat, type ToolResult } from "@/core/types";
import {
  agendaBetween, createEvent, dropEvent, keepHere, moveEvent, readWhole, remindersBetween, sayAgenda, sayHours, sayOccurrence, searchAgenda, type Match,
} from "../agenda";
import { db, newId } from "../db";
import { calendarList } from "../google/calendar";
import { GoogleError, getLink, has } from "../google/link";
import { soundCheck } from "../readiness";
import { bool, choice, flag, int, no, num, oneOf, str, text, yes, type Tool } from "./kit";

/** The day as it stands, with what has just been written in it. */
const dayPanel = async (day: Day, profile: Profile, fresh?: Occurrence): Promise<NewPanel> => {
  const [{ items, silent }, reminders] = await Promise.all([agendaBetween(day, day, profile), remindersBetween(`${day}T00:00`, `${day}T23:59`)]);
  const all = fresh && !items.some((o) => o.id === fresh.id) ? sortOccurrences([...items, fresh]) : items;
  return { kind: "agenda", title: longDay(day), from: day, to: day, items: all, reminders, silent };
};

// ---------- Finding an event by name ----------

const canChange = (o: Occurrence) => !o.calendar || Boolean(o.google?.editable);

async function findEvent(name: string, day: Day | null, profile: Profile): Promise<Occurrence | null> {
  const pick = (list: Occurrence[]) => find(list.filter(canChange), name, (o) => o.title) ?? find(list, name, (o) => o.title);
  const today = dayOf(now(profile.city.tz));
  const { items, silent } = await agendaBetween(day ?? today, day ?? addDays(today, 60), profile);
  const here = pick(items);
  if (here) return here;
  // Not found in an agenda that did not answer proves nothing.
  if (silent.length) throw new GoogleError("reseau", `${noAnswer(silent)}. Réessaie dans un instant.`);
  if (day) return null;
  for (const past of [false, true]) {
    const further = pick((await searchAgenda(name, past, profile).catch(() => [])).map((m) => m.o));
    if (further) return further;
  }
  return null;
}

const notMine = (o: Occurrence) =>
  no(
    o.google
      ? `« ${o.title} » est une invitation, ou vient d'un agenda que je peux seulement lire (« ${o.calendar} ») : je ne peux pas le changer. Cela se fait dans Google Agenda.`
      : `« ${o.title} » vient de l'agenda connecté « ${o.calendar} » : je peux le lire, mais il se modifie dans l'application d'origine.`
  );

/** Nobody gets an email without the owner having decided so. */
const askFirst = (guests: string[], what: string): ToolResult =>
  no(`Rien n'est fait encore : ${join(guests.slice(0, 5))}${guests.length > 5 ? " et d'autres" : ""} ${guests.length > 1 ? "participent" : "participe"} à ce rendez-vous. Demande s'il faut prévenir par e-mail ${what}, puis recommence avec prevenir_invites à vrai ou à faux.`);

const told = (guests: string[], notify: boolean) => (guests.length ? (notify ? " Google prévient les invités par e-mail." : " Les invités n'ont pas été prévenus.") : "");

const WHEN = "date et heure locales AAAA-MM-JJTHH:MM";
const NAMED = text("titre actuel, même approximatif");
const THAT_DAY = text("AAAA-MM-JJ : le jour concerné");
const TELL = flag("vrai ou faux : prévenir les invités par e-mail. Seulement après avoir demandé");
const timed = (v: unknown) => /\d[T ]\d/.test(str(v));

export const agendaTools: Tool[] = [
  {
    name: "agenda_consulter",
    about: "Lit l'agenda et les rappels d'une période et les affiche. Ou bien retrouve un événement par ses mots, à venir ou passé, même lointain.",
    reads: true,
    args: {
      du: text("AAAA-MM-JJ, aujourd'hui par défaut"),
      au: text("AAAA-MM-JJ, sept jours plus tard par défaut"),
      chercher: text("au lieu d'une période : les mots à retrouver"),
      passe: flag("avec chercher : vrai pour chercher dans le passé"),
    },
    async run(args, { profile }) {
      const today = dayOf(now(profile.city.tz));
      const wanted = str(args.chercher, 120);
      if (wanted) return await lookFor(wanted, bool(args.passe), today, profile);
      const from = dayOf(parseLocal(args.du) ?? `${today}T00:00`);
      const last = dayOf(parseLocal(args.au) ?? `${args.du ? from : addDays(from, 6)}T00:00`);
      const to = last < from ? from : last > addDays(from, 61) ? addDays(from, 61) : last;
      const [{ items, silent }, reminders] = await Promise.all([agendaBetween(from, to, profile), remindersBetween(`${from}T00:00`, `${to}T23:59`)]);
      const parts = [
        items.length ? sayAgenda(items, from, to, today) : silent.length ? "" : `Rien de prévu ${from === to ? nearDay(from, today) : `du ${longDay(from)} au ${longDay(to)}`}.`,
        reminders.length ? `Rappels : ${reminders.map((r) => `${nearDay(dayOf(r.at), today)} à ${clock(hourOf(r.at))}, ${r.text}`).join(" ; ")}` : "",
        silent.length ? `${noAnswer(silent)} : il manque peut-être des choses. Dis-le, n'affirme pas que le reste est libre.` : "",
      ];
      return yes(parts.filter(Boolean).join("\n"), {
        panel: { kind: "agenda", title: from === to ? longDay(from) : `Du ${longDay(from)} au ${longDay(to)}`, from, to, items, reminders, silent },
      });
    },
  },
  {
    name: "agenda_ajouter",
    about: "Ajoute un événement à l'agenda (dans Google Agenda s'il est relié). Pour un simple « rappelle-moi », préfère rappel_creer.",
    args: {
      titre: text("titre court"),
      debut: text(`${WHEN}, ou AAAA-MM-JJ pour une journée entière`),
      fin: text(WHEN),
      lieu: text("lieu"),
      notes: text("détails utiles"),
      repetition: choice(REPEATS, "série ; « ouvres » = du lundi au vendredi"),
      agenda: text("seulement si la personne en nomme un : le nom de l'agenda Google, ou « delta » pour ne pas l'écrire dans Google"),
    },
    required: ["titre", "debut"],
    async run(args, { profile }) {
      const title = str(args.titre, 120);
      const start = parseLocal(args.debut);
      if (!title || !start) return no("Il me faut un titre et une date au format AAAA-MM-JJTHH:MM.");
      const allDay = !timed(args.debut);
      let end = parseLocal(args.fin, "23:59");
      if (end && end <= start) end = null;
      const event: EventDraft & { repeat: Repeat } = {
        title,
        start,
        end: end ?? (allDay ? null : addMinutes(start, 60)),
        allDay,
        place: str(args.lieu, 120),
        notes: str(args.notes, 1000),
        repeat: oneOf(args.repetition, REPEATS, "jamais"),
      };
      const where = await chosenCalendar(str(args.agenda, 60));
      if (typeof where !== "string") return where;
      const day = dayOf(start);
      const { items } = await agendaBetween(day, day, profile);
      if (items.some((o) => o.title === title && o.start === start)) return yes("C'est déjà dans l'agenda, je n'ai rien ajouté.");
      const clash = allDay ? [] : items.filter((o) => !o.allDay && o.start < event.end! && (o.end ?? addMinutes(o.start, 30)) > event.start);
      let trouble = "";
      const written = await createEvent(event, profile, where).catch((e: unknown) => {
        // What was asked must not be lost because Google is away.
        if (!(e instanceof GoogleError)) throw e;
        trouble = ` Mais Google n'a pas pu l'enregistrer (${e.message.replace(/\.$/, "")}) : je le garde dans mon agenda à moi. Il pourra être envoyé dans Google depuis les réglages.`;
        return keepHere(event);
      });
      const today = dayOf(now(profile.city.tz));
      return yes(
        `Ajouté${written.google ? ` dans ${written.google.main ? "Google Agenda" : `l'agenda « ${written.calendar} »`}` : ""} : ${title}, ${nearDay(day, today)}${allDay ? "" : ` de ${clock(hourOf(event.start))} à ${clock(hourOf(event.end!))}`}` +
          `${event.repeat === "jamais" ? "" : `, ${REPEAT_WORDS[event.repeat]}`}.${trouble}` +
          (clash.length ? ` Attention, cela chevauche ${join(clash.map((o) => `« ${o.title} » (${sayHours(o)})`))}.` : "") +
          (start < now(profile.city.tz) && event.repeat === "jamais" ? " Note : cette date est déjà passée." : ""),
        { panel: await dayPanel(day, profile, written), changed: true }
      );
    },
  },
  {
    name: "agenda_modifier",
    about: "Déplace ou corrige un événement de l'agenda.",
    args: {
      evenement: NAMED,
      date: THAT_DAY,
      debut: text(`nouveau début, ${WHEN}`),
      fin: text(`nouvelle fin, ${WHEN}`),
      titre: text("nouveau titre"),
      lieu: text("nouveau lieu"),
      notes: text("nouveaux détails, à la place des anciens"),
      toute_la_serie: flag("vrai pour changer toutes les répétitions, sinon ce jour-là seulement"),
      prevenir_invites: TELL,
    },
    required: ["evenement"],
    async run(args, { profile }) {
      const only = parseLocal(args.date);
      const o = await findEvent(str(args.evenement), only ? dayOf(only) : null, profile);
      if (!o) return no("Je ne trouve pas cet événement dans l'agenda.");
      if (!canChange(o)) return notMine(o);
      const start = parseLocal(args.debut, o.allDay ? "00:00" : hourOf(o.start));
      const end = parseLocal(args.fin, "23:59");
      if (end && end <= (start ?? o.start)) return no("La fin serait avant le début.");
      const change = {
        ...(str(args.titre, 120) ? { title: str(args.titre, 120) } : {}),
        ...(args.lieu !== undefined ? { place: str(args.lieu, 120) } : {}),
        ...(args.notes !== undefined ? { notes: str(args.notes, 1000) } : {}),
        ...(start ? { start, allDay: o.allDay && !timed(args.debut) } : {}),
        ...(end ? { end } : {}),
      };
      if (!Object.keys(change).length) return no("Que faut-il changer : l'heure, le titre, le lieu ?");
      const whole = await readWhole(o, profile);
      if (!whole) return no("Cet événement n'existe plus.");
      if (whole.guests.length && args.prevenir_invites === undefined) return askFirst(whole.guests, "de ce changement");
      const notify = bool(args.prevenir_invites);
      const all = Boolean(whole.series && bool(args.toute_la_serie));
      const after = await moveEvent(o, whole, change, { all, notify }, profile);
      const today = dayOf(now(profile.city.tz));
      const day = dayOf(after.start);
      return yes(
        `C'est modifié : ${after.title}, ${nearDay(day, today)}, ${sayHours(after)}.${whole.series ? (all ? " Toute la série a suivi." : " Ce jour-là seulement ; la série continue comme avant.") : ""}${told(whole.guests, notify)}`,
        { panel: await dayPanel(day, profile), changed: true }
      );
    },
  },
  {
    name: "agenda_supprimer",
    about: "Retire un événement de l'agenda.",
    args: {
      evenement: NAMED,
      date: THAT_DAY,
      toute_la_serie: flag("vrai pour effacer toutes les répétitions, sinon ce jour-là seulement"),
      prevenir_invites: TELL,
    },
    required: ["evenement"],
    asks: (args) => `retirer « ${str(args.evenement, 80)} » de l'agenda`,
    async run(args, { profile }) {
      const only = parseLocal(args.date);
      const o = await findEvent(str(args.evenement), only ? dayOf(only) : null, profile);
      if (!o) return no("Je ne trouve pas cet événement dans l'agenda.");
      if (!canChange(o)) return notMine(o);
      const whole = await readWhole(o, profile);
      if (!whole) return no("Cet événement n'existe plus.");
      if (whole.guests.length && args.prevenir_invites === undefined) return askFirst(whole.guests, "de l'annulation");
      const notify = bool(args.prevenir_invites);
      const all = Boolean(whole.series && bool(args.toute_la_serie));
      await dropEvent(o, { all, notify });
      const day = nearDay(dayOf(o.start), dayOf(now(profile.city.tz)));
      return yes(
        (whole.series ? (all ? `Toute la série « ${o.title} » est supprimée.` : `« ${o.title} » est retiré ${day} seulement ; la série continue.`) : `« ${o.title} » (${day}) est supprimé.`) + told(whole.guests, notify),
        { changed: true }
      );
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
    asks: (args) => `annuler le rappel « ${str(args.texte, 80)} »`,
    async run(args) {
      const pending = (await db.all("reminder")).filter((r) => !r.sent || r.repeat !== "jamais");
      const r = find(pending, str(args.texte), (x) => x.text);
      if (!r) return no(pending.length ? `Je ne trouve pas ce rappel. En attente : ${pending.map((x) => clip(x.text, 60)).join(" ; ")}.` : "Aucun rappel n'est programmé.");
      await db.remove("reminder", r.id);
      return yes(`Rappel annulé : ${r.text}.`, { changed: true });
    },
  },
];

/** The calendar that was named: its address, "" for the usual one, or a refusal. */
async function chosenCalendar(named: string): Promise<string | ToolResult> {
  if (!named) return "";
  if (/^delta$/i.test(named)) return "delta";
  const link = await getLink();
  if (!has(link, "agenda")) return "";
  const writable = (await calendarList(link)).filter((c) => c.writable);
  const hit = find(writable, named, (c) => c.name);
  return hit ? hit.id : no(`Je ne vois pas d'agenda « ${named} » où écrire. Il y a : ${join(writable.map((c) => c.name))}. Demande lequel choisir.`);
}

async function lookFor(wanted: string, past: boolean, today: Day, profile: Profile): Promise<ToolResult> {
  const found = await searchAgenda(wanted, past, profile);
  if (!found.length) return no(`Rien qui parle de « ${wanted} » ${past ? "dans l'année écoulée" : "dans l'année qui vient"}. ${past ? "" : "Tu peux chercher dans le passé avec passe à vrai. "}Sinon, dis-le simplement.`);
  // A weekly lesson must not hide everything else.
  const seen = new Map<string, number>();
  const kept: Match[] = [];
  for (const m of found) {
    const n = (seen.get(m.o.title) ?? 0) + 1;
    seen.set(m.o.title, n);
    if (n <= 3 && kept.length < 10) kept.push(m);
  }
  const lines = kept.map(
    ({ o, notes, guests }) =>
      `- ${nearDay(dayOf(o.start), today)} (${dayOf(o.start)}), ${sayOccurrence(o)}${guests.length ? `. Avec ${join(guests.slice(0, 6))}` : ""}${notes ? `. Notes : ${clip(notes.replace(/\s+/g, " "), 300)}` : ""}`
  );
  const items = sortOccurrences(kept.map((m) => m.o));
  return yes(`${past ? "Du plus récent au plus ancien" : "Du plus proche au plus lointain"} :\n${lines.join("\n")}`, {
    panel: { kind: "agenda", title: `Agenda : ${clip(wanted, 40)}`, from: dayOf(items[0].start), to: items.map(lastDay).sort().at(-1)!, items, reminders: [] },
  });
}

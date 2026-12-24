"use server";

import { capital } from "@/core/text";
import { addMinutes, dayOf, parseLocal } from "@/core/time";
import { REPEATS, type AgendaEvent, type Day, type EventDraft, type Local, type Repeat } from "@/core/types";
import { createEvent } from "../agenda";
import { db } from "../db";
import { deleteEvent as deleteFromGoogle, patchEvent, patchSeries } from "../google/calendar";
import { GoogleError } from "../google/link";
import { getProfile } from "../profile";
import { TODO } from "../tools/lists";
import { Invalid, act, block, line, need, type Outcome } from "./common";

const repeatOf = (v: unknown): Repeat => (REPEATS.includes(v as Repeat) ? (v as Repeat) : "jamais");

/** Dates that make sense, in the shape Delta keeps them. */
function timesOf(e: Pick<EventDraft, "start" | "end" | "allDay">): Pick<EventDraft, "start" | "end" | "allDay"> {
  const start = need(parseLocal(e.start), "Cette date n'est pas valable.");
  let end = parseLocal(e.end, "23:59");
  if (end && end < start) need(false, "La fin arrive avant le début.");
  if (e.allDay) return { start: `${dayOf(start)}T00:00`, end: end && dayOf(end) > dayOf(start) ? `${dayOf(end)}T23:59` : null, allDay: true };
  if (!end) end = addMinutes(start, 60);
  return { start, end, allDay: false };
}

/** Google's refusals are already written for the owner. */
async function atGoogle<T>(work: Promise<T>): Promise<T> {
  return work.catch((e: unknown) => {
    if (e instanceof GoogleError) throw new Invalid(e.message);
    throw e;
  });
}

/** `where`: a Google calendar, "delta", or "" for the usual place. Only for a new event. */
export async function saveEvent(id: string | null, e: Omit<AgendaEvent, "except">, where = ""): Promise<Outcome> {
  return act(
    async () => {
      const event = {
        title: need(line(e.title, 120), "Donne un titre à cet événement."),
        ...timesOf(e),
        place: line(e.place, 120),
        notes: block(e.notes, 1000),
        repeat: repeatOf(e.repeat),
      };
      if (id) need(await db.patch("event", id, event), "Cet événement n'existe plus.");
      else await atGoogle(createEvent(event, await getProfile(), String(where)));
    },
    { plan: true }
  );
}

/** Only what was touched in the form comes here, and only that goes to Google. */
export async function saveGoogleEvent(calendar: string, event: string, series: boolean, change: Partial<EventDraft>, notify: boolean): Promise<Outcome> {
  return act(
    async () => {
      const update: Partial<EventDraft> = {};
      if (change.title !== undefined) update.title = need(line(change.title, 300), "Donne un titre à cet événement.");
      if (change.place !== undefined) update.place = line(change.place, 300);
      if (change.notes !== undefined) update.notes = block(change.notes, 8000);
      if (change.repeat !== undefined && change.repeat !== "autre") update.repeat = repeatOf(change.repeat);
      if (change.start !== undefined) Object.assign(update, timesOf({ start: change.start, end: change.end ?? null, allDay: Boolean(change.allDay) }));
      const { tz } = (await getProfile()).city;
      await atGoogle((series ? patchSeries : patchEvent)(String(calendar), String(event), update, tz, Boolean(notify)));
    },
    { plan: true }
  );
}

export async function deleteGoogleEvent(calendar: string, event: string, notify: boolean): Promise<Outcome> {
  return act(async () => atGoogle(deleteFromGoogle(String(calendar), String(event), Boolean(notify))), { plan: true });
}

/** One day of a series, or everything when `day` is null. */
export async function deleteEvent(id: string, day: Day | null): Promise<Outcome> {
  return act(
    async () => {
      const event = await db.get("event", id);
      if (!event) return;
      if (day && event.repeat !== "jamais") await db.patch("event", id, { except: [...event.except, dayOf(day)] });
      else await db.remove("event", id);
    },
    { plan: true }
  );
}

export async function saveReminder(id: string | null, r: { text: string; at: Local; repeat: Repeat }): Promise<Outcome> {
  return act(
    async () => {
      const text = need(line(r.text, 300), "Que faut-il te rappeler ?");
      const at = need(parseLocal(r.at), "Cette date n'est pas valable.");
      const reminder = { text, at, repeat: repeatOf(r.repeat), sent: null };
      if (id) need(await db.patch("reminder", id, reminder), "Ce rappel n'existe plus.");
      else await db.add("reminder", reminder);
    },
    { plan: true }
  );
}

export async function deleteReminder(id: string): Promise<Outcome> {
  return act(async () => void (await db.remove("reminder", id)), { plan: true });
}

export async function addItem(list: string, text: string, due: Day | null): Promise<Outcome> {
  return act(async () => {
    const what = need(line(text, 200), "Écris quelque chose à ajouter.");
    const day = parseLocal(due);
    const id = await db.add("item", { list: line(list, 40) || TODO, text: capital(what), done: false, due: day ? dayOf(day) : null });
    return { id };
  });
}

export async function changeItem(id: string, change: { text?: string; due?: Day | null; done?: boolean }): Promise<Outcome> {
  return act(async () => {
    const day = parseLocal(change.due);
    await db.patch("item", id, {
      ...(change.text !== undefined ? { text: need(line(change.text, 200), "Écris quelque chose.") } : {}),
      ...(change.due !== undefined ? { due: day ? dayOf(day) : null } : {}),
      ...(change.done !== undefined ? { done: Boolean(change.done) } : {}),
    });
  });
}

export async function deleteItems(...ids: string[]): Promise<Outcome> {
  return act(async () => void (await db.remove("item", ...ids)));
}

export async function hearBrief(id: string): Promise<Outcome> {
  return act(async () => void (await db.patch("brief", id, { heard: true })));
}

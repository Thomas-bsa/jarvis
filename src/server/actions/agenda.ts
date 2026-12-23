"use server";

import { capital } from "@/core/text";
import { addMinutes, dayOf, parseLocal } from "@/core/time";
import { REPEATS, type AgendaEvent, type Day, type Local, type Repeat } from "@/core/types";
import { db } from "../db";
import { TODO } from "../tools/lists";
import { act, block, line, need, type Outcome } from "./common";

const repeatOf = (v: unknown): Repeat => (REPEATS.includes(v as Repeat) ? (v as Repeat) : "jamais");

export async function saveEvent(id: string | null, e: Omit<AgendaEvent, "except">): Promise<Outcome> {
  return act(
    async () => {
      const title = need(line(e.title, 120), "Donne un titre à cet événement.");
      const start = need(parseLocal(e.start), "Cette date n'est pas valable.");
      let end = parseLocal(e.end, "23:59");
      if (end && end < start) need(false, "La fin arrive avant le début.");
      if (!end && !e.allDay) end = addMinutes(start, 60);
      const event = {
        title,
        start: e.allDay ? `${dayOf(start)}T00:00` : start,
        end: e.allDay ? (end && dayOf(end) > dayOf(start) ? `${dayOf(end)}T23:59` : null) : end,
        allDay: Boolean(e.allDay),
        place: line(e.place, 120),
        notes: block(e.notes, 1000),
        repeat: repeatOf(e.repeat),
      };
      if (id) need(await db.patch("event", id, event), "Cet événement n'existe plus.");
      else await db.add("event", { ...event, except: [] });
    },
    { plan: true }
  );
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

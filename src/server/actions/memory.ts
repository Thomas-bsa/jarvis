"use server";

import { redirect } from "next/navigation";
import { db } from "../db";
import { act, block, line, need, type Outcome } from "./common";

export async function saveFact(id: string | null, text: string): Promise<Outcome> {
  return act(async () => {
    const fact = need(line(text, 400), "Écris ce que Delta doit savoir.");
    if (id) await db.patch("fact", id, { text: fact, from: "dit", was: "" });
    else await db.add("fact", { text: fact, from: "dit" });
  });
}

export async function deleteFact(id: string): Promise<Outcome> {
  return act(async () => void (await db.remove("fact", id)));
}

export async function saveNote(id: string | null, note: { title: string; body: string }): Promise<Outcome> {
  return act(async () => {
    const body = block(note.body, 40000);
    const title = need(line(note.title, 120) || line(body.replace(/^#+\s*/, ""), 60), "Cette note est vide.");
    if (!id) return { id: await db.add("note", { title, body }) };
    need(await db.patch("note", id, { title, body }), "Cette note n'existe plus.");
    return { id };
  });
}

export async function deleteNote(id: string): Promise<Outcome> {
  return act(async () => void (await db.remove("note", id)));
}

export async function deleteTalk(id: string): Promise<Outcome> {
  const result = await act(async () => void (await db.remove("talk", id)));
  if (result.ok) redirect("/memoire?vue=conversations");
  return result;
}

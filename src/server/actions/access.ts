"use server";

import { redirect } from "next/navigation";
import { RELEASES } from "@/core/news";
import { completeProfile } from "@/core/profile";
import { parseHour } from "@/core/time";
import type { Profile } from "@/core/types";
import { MIN_CODE, createOwner, enter, hasOwner, isOwner, signOut, takePassage } from "../auth";
import { db } from "../db";
import { planNext } from "../horloge";
import { getProfile, saveProfile } from "../profile";
import { cleanProfile } from "../clean";
import type { Outcome } from "./common";

export async function openDoor(_: Outcome, form: FormData): Promise<Outcome> {
  const code = String(form.get("code") ?? "");
  try {
    if (await hasOwner()) {
      const entry = await enter(code);
      if (entry === "faux") return { ok: false, error: "Ce n'est pas le bon code." };
      if (entry === "bloque") return { ok: false, error: "Trop d'essais. Réessaie dans un quart d'heure." };
    } else {
      if (code.length < MIN_CODE) return { ok: false, error: `Il faut au moins ${MIN_CODE} caractères.` };
      if (code !== String(form.get("encore") ?? "")) return { ok: false, error: "Les deux codes sont différents." };
      if (!(await createOwner(code))) return { ok: false, error: "Un code vient d'être créé sur un autre appareil. Recharge la page." };
    }
  } catch (e) {
    console.error("access", e);
    return { ok: false, error: "La base de données ne répond pas. Réessaie dans un instant." };
  }
  redirect("/");
}

/** From the picture shown by a device that is already in. */
export async function openWithPassage(token: string): Promise<Outcome> {
  let open: boolean;
  try {
    open = /^[\w-]{43}$/.test(token) && (await takePassage(token));
  } catch (e) {
    console.error("passage", e);
    return { ok: false, error: "La base de données ne répond pas. Réessaie dans un instant." };
  }
  if (!open) return { ok: false, error: "Ce lien a déjà servi, ou il a plus de cinq minutes. Refais-en un, ou entre ton code." };
  redirect("/");
}

export async function leave(): Promise<void> {
  await signOut();
  redirect("/entrer");
}

const FIRST_PROTOCOLS = [
  {
    name: "Matin",
    instruction:
      "Salue-moi et donne l'heure. Dis la météo du jour en une phrase, avec ce qu'elle change pour moi. Puis mon agenda, mes rappels et ce qui presse dans mes listes. Finis par les deux ou trois nouvelles les plus importantes.",
  },
  {
    name: "Soir",
    instruction:
      "Fais le point avec moi sur la journée : ce qui était prévu, ce qui reste à faire. Présente demain. Propose de reporter ce qui n'est pas fait, et demande si j'ai quelque chose à noter ou à retenir.",
  },
  {
    name: "Concentration",
    instruction:
      "Demande-moi sur quoi je travaille si je ne l'ai pas dit. Lance un minuteur de 25 minutes nommé « Concentration », souhaite-moi bon travail, puis tais-toi jusqu'à la fin. À la fin, propose cinq minutes de pause.",
  },
  {
    name: "Interrogation",
    instruction:
      "Demande-moi le sujet et le niveau si je ne les ai pas donnés. Pose une question à la fois, attends ma réponse, corrige en une ou deux phrases, et monte la difficulté quand je réponds bien. Au bout de dix questions, dis-moi ce que je maîtrise et ce que je dois revoir.",
  },
];

/** The last step of the birth: Delta knows its owner, and its first protocols. */
export async function giveBirth(chosen: Partial<Profile>, morning: string | null): Promise<Outcome> {
  if (!(await isOwner())) redirect("/entrer");
  try {
    const profile = cleanProfile(chosen, completeProfile(await getProfile()));
    if (!profile.name) return { ok: false, error: "Dis-moi au moins ton prénom." };
    await saveProfile({ ...profile, born: true });
    if (!(await db.all("protocol", { limit: 1 })).length) {
      const time = parseHour(morning);
      for (const p of FIRST_PROTOCOLS) {
        await db.add("protocol", { ...p, time: p.name === "Matin" ? time : null, days: p.name === "Matin" ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 7], active: true });
      }
    }
    // Everything is new to someone who has just arrived: nothing to announce.
    await db.put("state", "nouveautes", { seen: RELEASES[0].id });
    await planNext();
  } catch (e) {
    console.error("birth", e);
    return { ok: false, error: "La base de données ne répond pas. Réessaie dans un instant." };
  }
  redirect("/?naissance=1");
}

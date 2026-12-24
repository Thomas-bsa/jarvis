"use server";

import { headers } from "next/headers";
import { plural } from "@/core/text";
import { sendToGoogle } from "../agenda";
import { calendarList } from "../google/calendar";
import { eraseHealth, syncHealth } from "../google/health";
import { GoogleError, WINGS, changeLink, getLink, knownToGoogle, readClient, returnAddress, saveClient, unlink, type Wing } from "../google/link";
import { siteUrl } from "../horloge";
import { getProfile } from "../profile";
import { Invalid, act, need, type Outcome } from "./common";

const refusal = (e: unknown) => (e instanceof GoogleError ? e.message : "Google ne répond pas. Réessaie dans un instant.");

/** The keys of the owner's own project at Google, tried at once. */
export async function saveKeys(id: string, secret: string): Promise<Outcome> {
  return act(async () => {
    const pasted = [String(id ?? "").slice(0, 5000), String(secret ?? "").slice(0, 5000)] as const;
    const client = readClient(...pasted);
    if (!client) {
      need(/\.apps\.googleusercontent\.com/.test(pasted.join(" ")), "L'identifiant client se termine par .apps.googleusercontent.com. Recopie-le en entier.");
      need(false, "Le code secret n'a pas la bonne forme. Recopie-le en entier, sans rien autour.");
    }
    const h = await headers();
    const site = siteUrl({ host: h.get("x-forwarded-host") ?? h.get("host") ?? "", proto: h.get("x-forwarded-proto") ?? "http" });
    need(await knownToGoogle(client!, returnAddress(site)), "Google ne reconnaît pas ces clés. Vérifie que l'identifiant et le code secret viennent du même client, et qu'ils sont complets.");
    await saveClient(client!);
    // A link that was lost because of the old keys may come back to life.
    if ((await getLink()).cut) await changeLink({ cut: null });
    return { say: "Google reconnaît tes clés." };
  });
}

export async function cutLink(): Promise<Outcome> {
  return act(unlink, { plan: true });
}

export async function turnWing(wing: Wing, on: boolean): Promise<Outcome> {
  return act(async () => {
    if (WINGS.includes(wing)) await changeLink({ [wing]: Boolean(on), rev: Date.now() });
  }, { plan: true });
}

export async function showCalendar(id: string, on: boolean): Promise<Outcome> {
  return act(async () => changeLink({ choice: { ...(await getLink()).choice, [String(id)]: Boolean(on) }, rev: Date.now() }), { plan: true });
}

/** Where new events go: a calendar, or "delta". */
export async function writeIn(id: string): Promise<Outcome> {
  return act(async () => {
    const link = await getLink();
    if (id !== "delta") need((await calendarList(link)).some((c) => c.id === id && c.writable), "Delta ne peut pas écrire dans cet agenda.");
    await changeLink({ target: id });
  });
}

/** Delta's own events move into Google Agenda. */
export async function sendEvents(): Promise<Outcome> {
  return act(
    async () => {
      const { sent, left } = await sendToGoogle(await getProfile()).catch((e: unknown) => {
        console.error("google send", e);
        throw new Invalid(refusal(e));
      });
      need(sent || !left, "Aucun agenda où écrire. Choisis-en un ci-dessus.");
      need(!left, `${plural(sent, "événement envoyé", "événements envoyés")}, il en reste ${left}. Réessaie dans un instant.`);
      return { say: `${plural(sent, "événement envoyé", "événements envoyés")} dans Google Agenda.` };
    },
    { plan: true }
  );
}

export async function syncNow(): Promise<Outcome> {
  return act(async () => {
    const state = await syncHealth(await getProfile());
    need(!state.trouble, state.trouble ?? "");
  });
}

export async function eraseHealthData(): Promise<Outcome> {
  return act(async () => {
    await eraseHealth();
    // Otherwise the next visit would bring everything back.
    await changeLink({ sante: false });
  });
}

"use server";

import { headers } from "next/headers";
import { parseHour } from "@/core/time";
import type { Connection, Protocol } from "@/core/types";
import { databaseVariable, db, newId } from "../db";
import { installClock, removeClock, siteUrl } from "../horloge";
import { later } from "../later";
import { getProfile } from "../profile";
import { calendarUrl, tryCalendar } from "../sources/ics";
import { webAddress } from "../sources/page";
import { trigger } from "../tools/protocols";
import { MOST, lookAt, rhythmOf } from "../watches";
import { freshDoor, setTalkDoor } from "../doors";
import { act, block, line, need, type Outcome } from "./common";

export async function saveProtocol(id: string | null, p: Protocol): Promise<Outcome> {
  return act(
    async () => {
      const protocol = {
        name: need(line(p.name, 60), "Donne un nom à ce protocole."),
        phrase: line(p.phrase, 80).replace(/^[«"“\s]+|[»"”\s.!]+$/g, ""),
        instruction: need(block(p.instruction, 2000), "Dis à Delta ce qu'il faut faire."),
        time: parseHour(p.time),
        days: [...new Set(p.days.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort(),
        active: Boolean(p.active),
      };
      if (protocol.time && !protocol.days.length) need(false, "Choisis au moins un jour.");
      if (!protocol.days.length) protocol.days = [1, 2, 3, 4, 5, 6, 7];
      if (id) need(await db.patch("protocol", id, protocol), "Ce protocole n'existe plus.");
      else await db.add("protocol", protocol);
    },
    { plan: true }
  );
}

export async function switchProtocol(id: string, active: boolean): Promise<Outcome> {
  return act(async () => void (await db.patch("protocol", id, { active: Boolean(active) })), { plan: true });
}

/** The address that starts a protocol from outside. Asking again makes a new one, and the old one dies. */
export async function openProtocolDoor(id: string, open: boolean): Promise<Outcome> {
  return act(async () => void need(await db.patch("protocol", id, { door: open ? freshDoor() : null }), "Ce protocole n'existe plus."));
}

/** The address where Siri talks to Delta. */
export async function openTalkDoor(open: boolean): Promise<Outcome> {
  return act(() => setTalkDoor(Boolean(open)));
}

export async function deleteProtocol(id: string): Promise<Outcome> {
  return act(async () => void (await db.remove("protocol", id)), { plan: true });
}

export interface WatchDraft {
  what: string;
  page: string;
  every: number;
  once: boolean;
}

export async function saveWatch(id: string | null, w: WatchDraft): Promise<Outcome> {
  return act(
    async () => {
      const what = need(line(w.what, 300), "Dis à Delta ce qu'il faut surveiller.");
      const page = line(w.page, 2000);
      const address = page ? need(webAddress(page), "L'adresse de la page n'est pas valable.").href : null;
      const known = id ? need(await db.get("watch", id), "Cette veille n'existe plus.") : null;
      if (!known && (await db.all("watch")).filter((x) => x.active).length >= MOST) need(false, `Il y a déjà ${MOST} veilles : arrête-en une d'abord.`);
      const every = rhythmOf(Number(w.every));
      const same = known && known.what === what && known.page === address;
      const watch = {
        what, page: address, every, once: Boolean(w.once), active: true, next: new Date(Date.now() + every * 3600 * 1000).toISOString(),
        last: same ? known.last : null, known: same ? known.known : "", news: same ? known.news : "", newsAt: same ? known.newsAt : null, failures: 0,
      };
      const key = id ?? newId();
      await db.put("watch", key, watch);
      // The first look sets the starting point, while the page is already back.
      if (!same) {
        const profile = await getProfile();
        later(() => lookAt({ ...watch, id: key, created: "" }, profile));
      }
    },
    { plan: true }
  );
}

export async function switchWatch(id: string, active: boolean): Promise<Outcome> {
  return act(async () => void (await db.patch("watch", id, { active: Boolean(active), next: new Date().toISOString(), failures: 0 })), { plan: true });
}

export async function deleteWatch(id: string): Promise<Outcome> {
  return act(async () => void (await db.remove("watch", id)), { plan: true });
}

/** Without waiting for the next look. */
export async function lookNow(id: string): Promise<Outcome> {
  return act(async () => {
    const watch = need(await db.get("watch", id), "Cette veille n'existe plus.");
    const said = await lookAt(watch, await getProfile());
    const after = await db.get("watch", id);
    need(!after?.failures, "La recherche n'a pas répondu. Delta réessaiera bientôt.");
    return { say: said ?? "Rien de nouveau." };
  });
}

export async function saveConnection(id: string | null, c: Connection): Promise<Outcome> {
  return act(async () => {
    const address = need(block(c.url, 1000), "Il manque l'adresse à appeler.");
    let url: URL | null = null;
    try {
      url = new URL(address);
    } catch {}
    if (!url || !/^https?:$/.test(url.protocol)) need(false, "L'adresse doit commencer par https://.");
    const header = line(c.header, 2000);
    if (header && !/^[\w-]+\s*:\s*\S/.test(header)) need(false, "L'en-tête s'écrit « Nom: valeur », par exemple « Authorization: Bearer … ».");
    const connection: Connection = {
      name: need(line(c.name, 60), "Donne un nom à cette connexion."),
      description: line(c.description, 200),
      url: address,
      method: c.method === "GET" || c.method === "PUT" ? c.method : "POST",
      body: block(c.body, 4000),
      header,
    };
    if (id) need(await db.patch("connection", id, connection), "Cette connexion n'existe plus.");
    else await db.add("connection", connection);
  });
}

export async function deleteConnection(id: string): Promise<Outcome> {
  return act(async () => void (await db.remove("connection", id)));
}

export async function tryConnection(id: string, value: string): Promise<Outcome> {
  return act(async () => {
    const c = need(await db.get("connection", id), "Cette connexion n'existe plus.");
    const r = await trigger(c, line(value, 500));
    need(r.ok, `Pas de succès : ${r.say}.`);
    return { say: r.say };
  });
}

export async function addCalendar(address: string, name: string): Promise<Outcome> {
  return act(
    async () => {
      const url = need(calendarUrl(String(address ?? "").slice(0, 2000)), "Colle l'adresse secrète de l'agenda, au format iCal (.ics).");
      let events = 0;
      try {
        events = await tryCalendar(url, (await getProfile()).city.tz);
      } catch (e) {
        need(false, /agenda/.test((e as Error).message) ? (e as Error).message : "Cette adresse ne répond pas. Vérifie qu'il s'agit bien de l'adresse iCal.");
      }
      await db.add("calendar", { name: line(name, 40) || "Agenda", url });
      return { say: events ? `Connecté : ${events} dates trouvées autour d'aujourd'hui.` : "Connecté, mais aucune date trouvée pour l'année à venir." };
    },
    { plan: true }
  );
}

export async function deleteCalendar(id: string): Promise<Outcome> {
  return act(async () => void (await db.remove("calendar", id)), { plan: true });
}

export async function startClock(): Promise<Outcome> {
  return act(async () => {
    need(databaseVariable(), "L'horloge intégrée a besoin de Supabase. Sur cet ordinateur, utilise l'adresse de secours.");
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
    const site = siteUrl({ host, proto: h.get("x-forwarded-proto") ?? "http" });
    try {
      await installClock(site);
    } catch (e) {
      console.error("clock", e);
      need(false, `La base refuse l'horloge intégrée (${(e as Error).message.slice(0, 140)}). Utilise l'adresse de secours ci-dessous.`);
    }
    return { say: "Horloge installée. Elle frappera dans la minute." };
  });
}

export async function stopClock(): Promise<Outcome> {
  return act(async () => {
    await removeClock();
  });
}

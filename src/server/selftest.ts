import "server-only";
import { UNREACHED, closeReason, wayAfter, wayInWords } from "@/core/lines";
import { plural } from "@/core/text";
import { healthInALine } from "@/core/health";
import { addDays, ago, dayOf, now, toLocal } from "@/core/time";
import type { Profile } from "@/core/types";
import { readMessage, say } from "@/voice/wire";
import { databaseVariable, db } from "./db";
import { GeminiError, OPEN, gemini, think, tryModel } from "./gemini";
import { clockRunning, reachable } from "./readiness";
import { calendarList, isShown, readRange as readGoogle } from "./google/calendar";
import { healthBetween, syncHealth } from "./google/health";
import { GoogleError, getLink, has, type Wing } from "./google/link";
import { findMails } from "./google/mail";
import { clockInstalled } from "./horloge";
import { openTicket, rememberAttempts } from "./live";
import { searchWeb } from "./sources/search";
import { trySpares } from "./spares";
import { speak } from "./speech";
import { digestPending, worthKeeping } from "./talks";
import { TelegramError, telegramHealth } from "./telegram/link";

// "Delta, are you all right?" Each part is tried for real, and says in plain words what is wrong.

export const STEPS = ["base", "memoire", "cle", "pensee", "secours", "voix", "direct", "horloge", "notifications", "web", "agenda", "courrier", "sante", "telegram"] as const;
export type Step = (typeof STEPS)[number];
export interface Check {
  ok: boolean;
  say: string;
}

export async function check(step: Step, profile: Profile): Promise<Check> {
  const start = Date.now();
  const ms = () => `${Date.now() - start} ms`;
  try {
    switch (step) {
      case "base": {
        await db.put("state", "essai", { at: Date.now() });
        const seen = await db.get("state", "essai");
        await db.remove("state", "essai");
        if (!seen) return { ok: false, say: "La base accepte l'écriture mais ne rend rien." };
        return { ok: true, say: databaseVariable() ? `La base de données répond en ${ms()}${process.env.VERCEL_REGION ? ` depuis ${process.env.VERCEL_REGION}` : ""}` : "Fichier local, sur cet ordinateur" };
      }
      case "memoire":
        return await tryMemory(profile);
      case "cle": {
        const r = await gemini<{ models?: unknown[] }>("models?pageSize=1000", { timeout: 10000 });
        return { ok: true, say: `Clé acceptée, ${r.models?.length ?? 0} modèles accessibles` };
      }
      case "pensee": {
        const a = await think({ contents: [{ role: "user", parts: [{ text: "Réponds par ce seul mot : prêt" }] }], timeout: 25000 });
        return { ok: true, say: `${a.model}, réponse en ${ms()}` };
      }
      case "secours":
        return await trySpare();
      case "voix": {
        const wav = await speak("Ma voix fonctionne, et la tienne m'arrive bien.", profile.voice);
        return { ok: wav.length > 5000, say: wav.length > 5000 ? `${profile.voice.label}, synthèse en ${ms()}` : "La voix est revenue vide." };
      }
      case "direct":
        return await tryLive(profile);
      case "horloge": {
        const [running, installed] = await Promise.all([clockRunning(), clockInstalled()]);
        return running
          ? { ok: true, say: "L'horloge bat : rappels et protocoles partiront à l'heure" }
          : { ok: false, say: installed ? "Installée, mais elle n'a pas encore frappé (attends une minute ou deux)" : "Pas encore activée : les rappels ne sonneront pas" };
      }
      case "web": {
        const found = await searchWeb("capitale de la France", profile, 20000);
        return found.sources.length
          ? { ok: true, say: `${plural(found.sources.length, "page trouvée", "pages trouvées")} en ${ms()}${found.text ? "" : ", par un moteur de secours"}` }
          : { ok: false, say: "Aucun moteur de recherche n'a répondu. Réessaie dans un instant." };
      }
      case "agenda":
      case "courrier":
      case "sante":
        return await tryGoogle(step, profile);
      case "notifications": {
        const n = (await db.all("device")).length;
        if (!n && (await reachable())) return { ok: true, say: "Sur Telegram seulement" };
        return { ok: n > 0, say: n ? `${n} appareil${n > 1 ? "s" : ""} averti${n > 1 ? "s" : ""}` : "Aucun appareil ne reçoit les notifications" };
      }
      case "telegram": {
        const t = await telegramHealth();
        if (!t) return { ok: true, say: "Pas relié. C'est facultatif : Réglages, Telegram" };
        if (t.trouble) return { ok: false, say: t.trouble };
        return t.paired ? { ok: true, say: `@${t.bot} répond en ${ms()}` } : { ok: false, say: `@${t.bot} est prêt, mais il ne te connaît pas encore : ouvre le lien des réglages` };
      }
    }
  } catch (e) {
    if (e instanceof GoogleError || e instanceof TelegramError) return { ok: false, say: e.message };
    return { ok: false, say: e instanceof GeminiError ? `${e.message}${e.detail && e.trouble !== "quota" ? ` (${e.detail.slice(0, 160)})` : ""}` : (e as Error).message };
  }
}

/** Who answers when Gemini has nothing left: Google's open models, then the services that the owner added. */
async function trySpare(): Promise<Check> {
  const start = Date.now();
  const open = await tryModel(OPEN[0]).then(
    () => `Gemma répond en ${Date.now() - start} ms`,
    (e: Error) => (e instanceof GeminiError && e.trouble === "cle" ? "" : e.message.replace("Gemini", "Gemma"))
  );
  const others = await trySpares();
  const good = others.filter((o) => !o.trouble);
  const said = [open, ...good.map((o) => `${o.name} répond en ${o.ms} ms`), ...others.flatMap((o) => (o.trouble ? [o.trouble.replace(/\.$/, "")] : []))].filter(Boolean).join(" ; ");
  // One of them is enough to go on.
  return { ok: open.includes("répond en") || good.length > 0, say: said || "Personne ne peut répondre à la place de Gemini." };
}

/** Google is asked for real: an authorisation may look fine and be worth nothing. */
async function tryGoogle(wing: Wing, profile: Profile): Promise<Check> {
  const link = await getLink();
  if (link.cut) return { ok: false, say: `${link.cut} Relie ton compte de nouveau (Réglages, Google)` };
  if (!has(link, wing)) return { ok: true, say: "Pas relié. C'est facultatif : Réglages, Google" };
  const start = Date.now();
  if (wing === "agenda") {
    const list = await calendarList(link);
    const day = dayOf(now(profile.city.tz));
    const { items, silent } = await readGoogle(link, day, addDays(day, 6), profile.city.tz);
    if (silent.length) return { ok: false, say: `Illisible pour le moment : ${silent.join(", ")}` };
    return { ok: true, say: `${plural(list.filter((c) => isShown(c, link)).length, "agenda lu", "agendas lus")} en ${Date.now() - start} ms, ${plural(items.length, "rendez-vous", "rendez-vous")} d'ici une semaine` };
  }
  if (wing === "courrier") {
    const unread = await findMails("is:unread in:inbox -category:promotions -category:social", 10, profile.city.tz);
    return { ok: true, say: `Boîte lue en ${Date.now() - start} ms, ${unread.length > 9 ? "dix messages non lus ou plus" : plural(unread.length, "message non lu", "messages non lus")}` };
  }
  const state = await syncHealth(profile);
  if (state.trouble) return { ok: false, say: state.trouble };
  const said = healthInALine(await healthBetween(addDays(dayOf(now(profile.city.tz)), -1), dayOf(now(profile.city.tz))), dayOf(now(profile.city.tz)));
  return { ok: true, say: `Lu en ${Date.now() - start} ms${said ? ` : ${said}` : ", aucune mesure aujourd'hui"}` };
}

/** What Delta remembers, and whether it still manages to sum up its conversations. */
async function tryMemory(profile: Profile): Promise<Check> {
  if (!worthKeeping(profile)) return { ok: false, say: "Tu as demandé à Delta de ne rien garder de vos conversations (Réglages, Données)." };
  const trouble = await digestPending(1, { now: true }).then(
    () => "",
    (e: Error) => e.message
  );
  const [talks, facts] = await Promise.all([db.all("talk", { newest: true, limit: 1000, omit: ["lines"] }), db.all("fact")]);
  const known = `${plural(facts.length, "souvenir")}`;
  if (!talks.length) return { ok: true, say: `Aucune conversation gardée pour l'instant, ${known}. Parle à Delta, puis relance l'examen` };
  const tz = profile.city.tz;
  const waiting = talks.filter((t) => !t.digested).length;
  const last = ago(toLocal(new Date(talks[0].end), tz), now(tz));
  return {
    ok: !trouble,
    say: `${plural(talks.length, "conversation gardée", "conversations gardées")}, la dernière ${last} ; ${known}${waiting ? ` ; ${plural(waiting, "résumé")} à écrire${trouble ? `, mais ${trouble.charAt(0).toLowerCase()}${trouble.slice(1)} En attendant, Delta relit le texte lui-même` : ", Delta relit le texte en attendant"}` : ""}`,
  };
}

/** Opens real voice lines until one of them speaks. */
async function tryLive(profile: Profile): Promise<Check> {
  const ticket = await openTicket({ system: "Tu es Delta. Réponds en français, en un mot.", profile });
  const ways = ticket.attempts;
  const failed: { label: string; reason: string }[] = [];
  const tried: string[] = [];
  const begun = Date.now();
  for (let i = 0; i < ways.length && Date.now() - begun < 80000; ) {
    const { label, model, setup } = ways[i];
    const start = Date.now();
    const result = await new Promise<string>((done) => {
      const ws = new WebSocket(ticket.url);
      ws.binaryType = "arraybuffer";
      let reached = false;
      const timer = setTimeout(() => finish(reached ? "pas de réponse" : UNREACHED), 12000);
      const finish = (r: string) => {
        clearTimeout(timer);
        try {
          ws.close();
        } catch {}
        done(r);
      };
      ws.onopen = () => {
        reached = true;
        ws.send(JSON.stringify({ setup }));
      };
      ws.onclose = (e) => finish(reached ? closeReason(e.code, e.reason) : UNREACHED);
      ws.onmessage = async (e) => {
        const m = await readMessage(e.data);
        if (m.setupComplete) ws.send(JSON.stringify(say("Dis seulement : prêt.", model)));
        if (m.serverContent?.modelTurn?.parts?.some((p) => p.inlineData?.data)) finish("ok");
      };
    });
    if (result === "ok") {
      await rememberAttempts(label, failed);
      return { ok: true, say: `${wayInWords(label)} : première voix en ${Date.now() - start} ms${tried.length ? `. Écarté : ${tried.join(" ; ")}` : ""}` };
    }
    if (result === UNREACHED) return { ok: false, say: "Le serveur n'arrive pas à joindre Google. Réessaie dans un instant." };
    tried.push(`${wayInWords(label)} (${result})`);
    for (const next = wayAfter(ways, i, result); i < next; i++) failed.push({ label: ways[i].label, reason: result });
  }
  await rememberAttempts(null, failed);
  return { ok: false, say: `Aucune ligne vocale n'a répondu : ${tried.join(" ; ")}. Delta passera par le relais.` };
}

import "server-only";
import type { Profile } from "@/core/types";
import { closeReason, readMessage, say } from "@/voice/wire";
import { databaseVariable, db } from "./db";
import { GeminiError, gemini, think } from "./gemini";
import { clockRunning } from "./readiness";
import { clockInstalled } from "./horloge";
import { openTicket, rememberAttempts } from "./live";
import { speak } from "./speech";

// "Delta, are you all right?" Each part is tried for real, and says in plain words what is wrong.

export const STEPS = ["base", "cle", "pensee", "voix", "direct", "horloge", "notifications"] as const;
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
      case "cle": {
        const r = await gemini<{ models?: unknown[] }>("models?pageSize=1000", { timeout: 10000 });
        return { ok: true, say: `Clé acceptée, ${r.models?.length ?? 0} modèles accessibles` };
      }
      case "pensee": {
        const a = await think({ contents: [{ role: "user", parts: [{ text: "Réponds par ce seul mot : prêt" }] }], timeout: 25000 });
        return { ok: true, say: `${a.model}, réponse en ${ms()}` };
      }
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
      case "notifications": {
        const n = (await db.all("device")).length;
        return { ok: n > 0, say: n ? `${n} appareil${n > 1 ? "s" : ""} averti${n > 1 ? "s" : ""}` : "Aucun appareil ne reçoit les notifications" };
      }
    }
  } catch (e) {
    return { ok: false, say: e instanceof GeminiError ? `${e.message}${e.detail && e.trouble !== "quota" ? ` (${e.detail.slice(0, 160)})` : ""}` : (e as Error).message };
  }
}

/** Opens real voice lines until one of them speaks. */
async function tryLive(profile: Profile): Promise<Check> {
  const ticket = await openTicket({ system: "Tu es Delta. Réponds en français, en un mot.", profile });
  const failed: { label: string; reason: string }[] = [];
  for (const attempt of ticket.attempts) {
    const start = Date.now();
    const result = await new Promise<string>((done) => {
      const ws = new WebSocket(ticket.url);
      ws.binaryType = "arraybuffer";
      const timer = setTimeout(() => finish("pas de réponse"), 12000);
      const finish = (r: string) => {
        clearTimeout(timer);
        try {
          ws.close();
        } catch {}
        done(r);
      };
      ws.onopen = () => ws.send(JSON.stringify({ setup: attempt.setup }));
      ws.onerror = () => finish("connexion impossible");
      ws.onclose = (e) => finish(closeReason(e.code, e.reason));
      ws.onmessage = async (e) => {
        const m = await readMessage(e.data);
        if (m.setupComplete) ws.send(JSON.stringify(say("Dis seulement : prêt.")));
        if (m.serverContent?.modelTurn?.parts?.some((p) => p.inlineData?.data)) finish("ok");
      };
    });
    if (result === "ok") {
      await rememberAttempts(attempt.label, failed);
      const web = attempt.label.includes("+web") ? ", avec recherche Google" : "";
      return { ok: true, say: `${attempt.model} parle après ${Date.now() - start} ms${web}${failed.length ? ` (écarté : ${failed.map((f) => `${f.label}, ${f.reason}`).join(" ; ")})` : ""}` };
    }
    failed.push({ label: attempt.label, reason: result });
  }
  await rememberAttempts(null, failed);
  return { ok: false, say: `Aucune ligne vocale n'a répondu. ${failed.map((f) => `${f.label} : ${f.reason}`).join(" ; ")}` };
}

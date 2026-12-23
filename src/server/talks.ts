import "server-only";
import { clip, fold, likeness } from "@/core/text";
import type { Line, Profile } from "@/core/types";
import { db } from "./db";
import { thinkJson } from "./gemini";
import { getProfile } from "./profile";

// What stays of a conversation: a title, a summary, and what Delta learned about its owner.

export const worthKeeping = (p: Profile) => p.keepTalks || p.learn;

export async function saveTalk(id: string, start: string, lines: Line[]): Promise<void> {
  const kept = lines
    .filter((l) => l.text.trim())
    .slice(-400)
    .map((l) => ({ who: l.who === "moi" ? ("moi" as const) : ("delta" as const), text: l.text.trim().slice(0, 4000) }));
  if (!kept.some((l) => l.who === "moi")) return;
  await db.put("talk", id, { start, end: new Date().toISOString(), lines: kept, title: clip(kept.find((l) => l.who === "moi")!.text, 60), summary: "", digested: false });
}

interface Digest {
  titre?: string;
  resume?: string;
  faits?: string[];
}

const SCHEMA = {
  type: "OBJECT",
  properties: {
    titre: { type: "STRING", description: "six mots au plus, sans point final" },
    resume: { type: "STRING", description: "une à trois phrases : ce qui a été dit, fait et décidé, avec les détails utiles pour plus tard" },
    faits: { type: "ARRAY", items: { type: "STRING" }, description: "faits durables et nouveaux sur la personne ; souvent aucun" },
  },
  required: ["titre", "resume", "faits"],
};

export async function digest(id: string): Promise<void> {
  const [talk, profile] = await Promise.all([db.get("talk", id), getProfile()]);
  if (!talk || talk.digested) return;
  const mine = talk.lines.filter((l) => l.who === "moi");
  if (mine.reduce((n, l) => n + l.text.length, 0) < 25) {
    // "Bonjour, au revoir": nothing to remember.
    if (profile.keepTalks) await db.patch("talk", id, { digested: true });
    else await db.remove("talk", id);
    return;
  }
  const facts = await db.all("fact");
  const name = profile.name || "La personne";
  const transcript = talk.lines.map((l) => `${l.who === "moi" ? name : "Delta"} : ${l.text}`).join("\n").slice(-24000);
  const d = await thinkJson<Digest>({
    strong: false,
    timeout: 30000,
    json: SCHEMA,
    system: `Tu tiens la mémoire de Delta, l'assistant personnel de ${name}. À partir d'une conversation, tu écris un titre, un résumé, et les faits durables qu'elle apprend sur ${name} : goûts, habitudes, proches, projets, études, travail, dates importantes.
Un fait est une phrase complète, vraie encore dans six mois, dite par ${name} (jamais une supposition, une tâche, un rendez-vous ou une demande ponctuelle). N'écris rien d'intime (santé, opinions, vie amoureuse) sauf demande claire de le retenir. Dans le doute, aucun fait.
Déjà connus, à ne pas répéter :
${facts.map((f) => `- ${f.text}`).join("\n").slice(-6000) || "- rien"}`,
    contents: [{ role: "user", parts: [{ text: transcript }] }],
  });
  if (profile.learn) {
    for (const raw of (d.faits ?? []).slice(0, 5)) {
      const text = clip(String(raw), 300);
      if (text.length < 8 || facts.some((f) => fold(f.text) === fold(text) || likeness(text, f.text) > 0.8)) continue;
      await db.add("fact", { text, from: "appris" });
    }
  }
  if (profile.keepTalks) {
    await db.patch("talk", id, { title: clip(d.titre || talk.title, 80), summary: clip(d.resume ?? "", 700), digested: true });
  } else await db.remove("talk", id);
}

/** Conversations cut short (closed tab, empty quota) are finished later. */
export async function digestPending(max = 1): Promise<number> {
  const waiting = (await db.all("talk", { newest: true, limit: 12, omit: ["lines"] })).filter(
    (t) => !t.digested && Date.now() - Date.parse(t.end) > 3 * 60 * 1000
  );
  let n = 0;
  for (const t of waiting.slice(0, max)) {
    await digest(t.id);
    n++;
  }
  return n;
}

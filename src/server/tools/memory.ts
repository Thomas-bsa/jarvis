import "server-only";
import { clip, find, fold, likeness } from "@/core/text";
import { dayOf, nearDay, now, toLocal } from "@/core/time";
import { db } from "../db";
import { no, str, text, yes, type Tool } from "./kit";

export const memoryTools: Tool[] = [
  {
    name: "memoire_retenir",
    about: "Retient pour toujours un fait durable sur la personne (goût, habitude, proche, projet, date). Pas les choses à faire.",
    args: { fait: text("une phrase complète et précise") },
    required: ["fait"],
    timing: "SILENT",
    async run(args) {
      const fact = str(args.fait, 400);
      if (!fact) return no("Il me faut le fait à retenir.");
      const known = await db.all("fact");
      if (known.some((f) => fold(f.text) === fold(fact))) return yes("Je le savais déjà.");
      await db.add("fact", { text: fact, from: "dit" });
      return yes("C'est retenu.", { changed: true });
    },
  },
  {
    name: "memoire_oublier",
    about: "Efface un fait de la mémoire, ou une note.",
    args: { fait: text("ce qu'il faut oublier, même approximatif") },
    required: ["fait"],
    async run(args) {
      const { fact, note } = await db.several("fact", "note");
      const wanted = str(args.fait);
      const f = find(fact, wanted, (x) => x.text, 0.35);
      const n = find(note, wanted, (x) => x.title, 0.5);
      if (f && (!n || likeness(wanted, f.text) >= likeness(wanted, n.title))) {
        await db.remove("fact", f.id);
        return yes(`Oublié : ${f.text}`, { changed: true });
      }
      if (n) {
        await db.remove("note", n.id);
        return yes(`Note supprimée : ${n.title}.`, { changed: true });
      }
      return no("Je ne trouve rien de tel dans ma mémoire.");
    },
  },
  {
    name: "note_enregistrer",
    about: "Enregistre ou complète une note longue (idée, compte rendu, cours, recette).",
    args: { titre: text("titre court"), contenu: text("le texte complet, en Markdown") },
    required: ["titre", "contenu"],
    async run(args) {
      const title = str(args.titre, 120);
      const body = str(args.contenu, 20000);
      if (!title || !body) return no("Il me faut un titre et un contenu.");
      const same = (await db.all("note")).find((n) => fold(n.title) === fold(title));
      const text = same ? `${same.body}\n\n${body}` : body;
      if (same) await db.patch("note", same.id, { body: text });
      else await db.add("note", { title, body });
      return yes(same ? `J'ai complété la note « ${same.title} ».` : `Note enregistrée : « ${title} ».`, {
        panel: { kind: "tableau", title, markdown: text },
        changed: true,
      });
    },
  },
  {
    name: "memoire_chercher",
    about: "Cherche dans les souvenirs, les notes et les conversations passées.",
    args: { recherche: text("mots-clés") },
    required: ["recherche"],
    async run(args, { profile }) {
      const wanted = str(args.recherche);
      const [{ fact, note }, talks] = await Promise.all([db.several("fact", "note"), db.all("talk", { newest: true, limit: 80 })]);
      const today = dayOf(now(profile.city.tz));
      const when = (iso: string) => nearDay(dayOf(toLocal(new Date(iso), profile.city.tz)), today);
      const hits: { score: number; say: string }[] = [];
      for (const f of fact) hits.push({ score: likeness(wanted, f.text), say: `Souvenir : ${f.text}` });
      for (const n of note) {
        hits.push({ score: Math.max(likeness(wanted, n.title) + 0.1, likeness(wanted, `${n.title} ${n.body}`)), say: `Note « ${n.title} » : ${clip(n.body, 700)}` });
      }
      for (const t of talks) {
        if (t.summary) hits.push({ score: likeness(wanted, `${t.title} ${t.summary}`), say: `Conversation (${when(t.start)}) : ${t.summary}` });
        for (const l of t.lines) {
          const score = likeness(wanted, l.text) - 0.08;
          if (score > 0.5) hits.push({ score, say: `${when(t.start)}, ${l.who === "moi" ? "la personne a dit" : "tu as dit"} : « ${clip(l.text, 300)} »` });
        }
      }
      const best = hits.filter((h) => h.score > 0.35).sort((a, b) => b.score - a.score).slice(0, 6);
      return best.length ? yes(best.map((h) => h.say).join("\n")) : no("Je n'ai rien là-dessus en mémoire.");
    },
  },
];

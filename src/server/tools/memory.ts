import "server-only";
import { hasSecret, scrub } from "@/core/secrets";
import { find, fold, likeness } from "@/core/text";
import { dayOf, parseLocal } from "@/core/time";
import { db } from "../db";
import { searchMemory } from "../memory";
import { no, str, text, yes, type Tool } from "./kit";

const NO_SECRETS = "Je ne garde jamais un mot de passe, un code ou un numéro de carte. Dis-le, et conseille un gestionnaire de mots de passe.";

export const memoryTools: Tool[] = [
  {
    name: "memoire_retenir",
    about: "Retient pour toujours un fait durable sur la personne (goût, habitude, proche, projet, date). Pas les choses à faire.",
    args: { fait: text("une phrase complète et précise, qui se comprend seule"), remplace: text("l'ancien fait que celui-ci rend faux, s'il y en a un") },
    required: ["fait"],
    timing: "SILENT",
    async run(args) {
      const fact = str(args.fait, 400);
      if (!fact) return no("Il me faut le fait à retenir.");
      if (hasSecret(fact)) return no(NO_SECRETS);
      const known = await db.all("fact");
      if (known.some((f) => fold(f.text) === fold(fact))) return yes("Je le savais déjà.");
      const old = str(args.remplace) ? find(known, str(args.remplace), (f) => f.text, 0.5) : null;
      if (old) {
        await db.patch("fact", old.id, { text: fact, from: "dit", was: old.text });
        return yes(`C'est retenu, à la place de : ${old.text}`, { changed: true });
      }
      await db.add("fact", { text: fact, from: "dit" });
      return yes("C'est retenu.", { changed: true });
    },
  },
  {
    name: "memoire_oublier",
    about: "Efface un fait de la mémoire, ou une note.",
    args: { fait: text("ce qu'il faut oublier, même approximatif") },
    required: ["fait"],
    asks: (args) => `effacer de ma mémoire « ${str(args.fait, 80)} »`,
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
    unlogged: ["contenu"],
    args: { titre: text("titre court"), contenu: text("le texte complet, en Markdown") },
    required: ["titre", "contenu"],
    async run(args) {
      const title = str(args.titre, 120);
      const given = str(args.contenu, 20000);
      const body = scrub(given);
      if (!title || !body) return no("Il me faut un titre et un contenu.");
      const same = (await db.all("note")).find((n) => fold(n.title) === fold(title));
      const text = same ? `${same.body}\n\n${body}` : body;
      if (same) await db.patch("note", same.id, { body: text });
      else await db.add("note", { title, body });
      return yes(`${same ? `J'ai complété la note « ${same.title} ».` : `Note enregistrée : « ${title} ».`}${body === given ? "" : ` Sans le mot de passe ou le code : ${NO_SECRETS}`}`, {
        panel: { kind: "tableau", title, markdown: text },
        changed: true,
      });
    },
  },
  {
    name: "memoire_chercher",
    about:
      "Retrouve tout ce qui a été dit, même il y a des mois : souvenirs, notes, et toutes les conversations passées, mot pour mot, y compris le début de celle-ci. À utiliser dès qu'on évoque quelque chose que tu n'as pas sous les yeux, et avant de dire que tu ne t'en souviens pas.",
    reads: true,
    args: {
      recherche: text("les mots qui ont pu être dits : noms propres, sujet, synonymes"),
      du: text("AAAA-MM-JJ, pour relire ce qui s'est dit ce jour-là"),
      au: text("AAAA-MM-JJ, dernier jour de la période"),
    },
    async run(args, { profile, talk }) {
      const from = parseLocal(args.du);
      const to = parseLocal(args.au);
      const found = await searchMemory({ wanted: str(args.recherche), from: from && dayOf(from), to: to && dayOf(to), talk }, profile);
      return found
        ? yes(`${found}\n\n(Ce sont vos propres paroles : réponds avec, naturellement, sans tout relire.)`)
        : no("Rien là-dessus, ni dans tes souvenirs ni dans vos conversations. Essaie avec d'autres mots si tu en vois ; sinon dis-le simplement, et demande.");
    },
  },
];

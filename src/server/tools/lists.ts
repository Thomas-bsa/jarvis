import "server-only";
import { capital, clip, find, fold, list as join, plural } from "@/core/text";
import { addDays, dayOf, nearDay, now, parseLocal } from "@/core/time";
import type { NewPanel } from "@/core/types";
import { db, newId, type Doc } from "../db";
import { choice, many, no, oneOf, str, strings, text, yes, type Tool } from "./kit";

export const TODO = "À faire";

const sameList = (a: string, b: string) => fold(a) === fold(b);

/** "les courses" → the existing list "Courses", or a new one with that name. */
function listName(raw: string, items: Doc<"item">[]): string {
  const wanted = raw.replace(/^(?:ma |mes |la |les |le |l'|liste (?:de |des |du |d')?)+/i, "").trim();
  if (!wanted || /^(?:taches?|todo|to do|a faire|choses a faire)$/.test(fold(wanted))) return TODO;
  return items.find((i) => sameList(i.list, wanted))?.list ?? capital(wanted).slice(0, 40);
}

const panel = (title: string, items: Doc<"item">[]): NewPanel => ({
  kind: "liste",
  title,
  items: items
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? "9").localeCompare(b.due ?? "9"))
    .map(({ id, text, done, due, list }) => ({ id, text, done, due, list })),
});

export const listTools: Tool[] = [
  {
    name: "liste_ajouter",
    about: "Ajoute des éléments à une liste (tâches, courses, livres…).",
    args: {
      elements: many("un élément par entrée"),
      liste: text("nom de la liste ; « À faire » par défaut"),
      echeance: text("AAAA-MM-JJ, pour une tâche à rendre"),
    },
    required: ["elements"],
    async run(args, { profile }) {
      const wanted = strings(args.elements).map((x) => x.slice(0, 200));
      if (!wanted.length) return no("Il me faut au moins un élément à ajouter.");
      const all = await db.all("item");
      const name = listName(str(args.liste, 60), all);
      const due = parseLocal(args.echeance);
      const open = all.filter((i) => i.list === name && !i.done);
      const fresh = wanted.filter((w) => !open.some((i) => fold(i.text) === fold(w)));
      const added: Doc<"item">[] = [];
      for (const w of fresh) {
        const item = { list: name, text: capital(w), done: false, due: due ? dayOf(due) : null };
        const id = newId();
        await db.put("item", id, item);
        added.push({ ...item, id, created: "" });
      }
      const already = wanted.length - fresh.length;
      return yes(
        `${added.length ? `Ajouté à « ${name} » : ${join(added.map((i) => i.text))}` : "Rien de nouveau"}` +
          `${due && added.length ? `, pour ${nearDay(dayOf(due), dayOf(now(profile.city.tz)))}` : ""}.${already ? ` ${plural(already, "élément y était déjà", "éléments y étaient déjà")}.` : ""}`,
        { panel: panel(name, [...open, ...added]), changed: true }
      );
    },
  },
  {
    name: "liste_consulter",
    about: "Lit une liste et l'affiche. Sans nom : tout ce qui reste à faire.",
    reads: true,
    args: { liste: text("nom de la liste") },
    async run(args, { profile }) {
      const all = await db.all("item");
      const name = str(args.liste, 60) ? listName(str(args.liste, 60), all) : null;
      const items = all.filter((i) => (name ? i.list === name : !i.done));
      const open = items.filter((i) => !i.done);
      if (!items.length) return yes(name ? `La liste « ${name} » est vide.` : "Il n'y a rien à faire dans les listes.");
      const today = dayOf(now(profile.city.tz));
      const say = (i: Doc<"item">) => `${i.text}${i.due ? ` (${i.due < today ? "en retard, " : ""}pour ${nearDay(i.due, today)})` : ""}`;
      const lists = [...new Set(open.map((i) => i.list))];
      return yes(
        open.length ? lists.map((l) => `${l} : ${open.filter((i) => i.list === l).map(say).join(" ; ")}`).join("\n") : `Tout est fait dans « ${name} ».`,
        { panel: panel(name ?? "Ce qui reste", items) }
      );
    },
  },
  {
    name: "liste_mettre_a_jour",
    about: "Coche, décoche ou supprime des éléments de liste.",
    args: {
      elements: many("les éléments, même approximatifs ; « tout » pour toute la liste"),
      action: choice(["cocher", "decocher", "supprimer"], "ce qu'il faut faire"),
      liste: text("nom de la liste, si utile"),
    },
    required: ["elements", "action"],
    asks: (args) => (args.action === "supprimer" ? `supprimer ${join(strings(args.elements).slice(0, 4).map((e) => `« ${clip(e, 40)} »`))} de la liste` : null),
    async run(args) {
      const action = oneOf(args.action, ["cocher", "decocher", "supprimer"], "cocher");
      const all = await db.all("item");
      const name = str(args.liste, 60) ? listName(str(args.liste, 60), all) : null;
      let pool = all.filter((i) => (!name || i.list === name) && (action === "supprimer" || i.done === (action === "decocher")));
      const chosen: Doc<"item">[] = [];
      const missing: string[] = [];
      for (const w of strings(args.elements)) {
        if (name && /^tou(?:t|s|te|tes)\b/.test(fold(w))) {
          chosen.push(...pool);
          pool = [];
          break;
        }
        const hit = find(pool, w, (i) => i.text);
        if (hit) {
          chosen.push(hit);
          pool = pool.filter((i) => i !== hit);
        } else missing.push(w);
      }
      if (!chosen.length) return no(`Je ne trouve pas ${join(missing.map((m) => `« ${m} »`)) || "ces éléments"} dans les listes.`);
      if (action === "supprimer") await db.remove("item", ...chosen.map((i) => i.id));
      else for (const i of chosen) await db.patch("item", i.id, { done: action === "cocher" });
      const verb = { cocher: "Coché", decocher: "Décoché", supprimer: "Supprimé" }[action];
      const left = all.filter((i) => i.list === chosen[0].list && !i.done && !(action !== "decocher" && chosen.includes(i))).length;
      return yes(
        `${verb} : ${join(chosen.slice(0, 8).map((i) => clip(i.text, 60)))}.${action === "cocher" ? ` Il reste ${plural(left, "élément")} dans « ${chosen[0].list} ».` : ""}` +
          `${missing.length ? ` Pas trouvé : ${join(missing)}.` : ""}`,
        { changed: true }
      );
    },
  },
];

/** What matters now: late, today or tomorrow, then the rest of the to-do list. */
export async function urgentItems(tz: string): Promise<{ id: string; text: string; due: string | null }[]> {
  const today = dayOf(now(tz));
  const open = (await db.all("item")).filter((i) => !i.done && (i.due || i.list === TODO));
  return open
    .filter((i) => !i.due || i.due <= addDays(today, 7))
    .sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"))
    .slice(0, 12)
    .map(({ id, text, due }) => ({ id, text, due }));
}

import "server-only";
import { calculate, compile, showNumber } from "@/core/math";
import { clip } from "@/core/text";
import type { ToolContext } from "./kit";
import { GeminiError, think, type Part } from "../gemini";
import { int, many, no, num, str, strings, text, yes, type Tool } from "./kit";

const EXPERT = `Tu es la réflexion profonde de Delta, une intelligence artificielle personnelle. On te confie les questions difficiles : problèmes scientifiques, exercices, code, décisions, textes à écrire.
Travaille avec rigueur : pose le problème, vérifie chaque calcul, contrôle le résultat (ordre de grandeur, dimensions, cas limites). Si l'énoncé est ambigu ou illisible, dis-le au lieu de deviner.
Réponds en français, en deux parties séparées par une ligne qui contient seulement ===
1. Ce que Delta dira à voix haute : l'essentiel en deux à quatre phrases naturelles, sans symbole ni notation.
2. Le tableau : la réponse complète et claire en Markdown, titres courts, formules en LaTeX entre $…$ ou $$…$$, code dans des blocs.`;

async function ponder(question: string, { image, profile }: ToolContext): Promise<{ said: string; board: string }> {
  const parts: Part[] = [];
  if (image) parts.push({ inlineData: { mimeType: "image/jpeg", data: image } });
  parts.push({ text: `${image ? "L'image montre ce que la personne regarde.\n" : ""}Demande de ${profile.name || "la personne"} : ${question}` });
  const { text } = await think({ system: EXPERT, contents: [{ role: "user", parts }], effort: "HIGH", deep: true, timeout: 100000 });
  const [said, ...rest] = text.split(/^\s*={3,}\s*$/m);
  const board = rest.join("\n").trim();
  return board ? { said: said.trim(), board } : { said: clip(text, 500), board: text };
}

export const mindTools: Tool[] = [
  {
    name: "reflechir",
    about: "Réflexion approfondie pour tout ce qui est difficile : exercice, démonstration, code, analyse, texte à rédiger. Affiche la réponse complète. Peut prendre une minute : préviens, puis continue la conversation.",
    args: { question: text("la demande complète, avec tout le contexte utile ; si une image est en jeu, dis quoi y regarder") },
    required: ["question"],
    timing: "WHEN_IDLE",
    async run(args, ctx) {
      const question = str(args.question, 8000);
      if (!question) return no("Il me faut la question.");
      try {
        const { said, board } = await ponder(question, ctx);
        return yes(`Réflexion terminée, la réponse complète est au tableau. À dire avec tes mots : ${said}\n\nTableau :\n${clip(board, 2500)}`, {
          panel: { kind: "tableau", title: clip(question, 60), markdown: board },
        });
      } catch (e) {
        if (e instanceof GeminiError) return no(`La réflexion a échoué. ${e.message}`);
        throw e;
      }
    },
  },
  {
    name: "tableau",
    about: "Affiche un texte à l'écran : étapes, comparaison, liste, tableau, formules, code. À utiliser dès que voir aide mieux qu'entendre.",
    unlogged: ["contenu"],
    args: { titre: text("titre court"), contenu: text("Markdown ; formules en LaTeX entre $…$") },
    required: ["titre", "contenu"],
    async run(args) {
      const markdown = str(args.contenu, 20000);
      if (!markdown) return no("Le contenu est vide.");
      return yes("C'est affiché. Commente-le sans le relire mot à mot.", {
        panel: { kind: "tableau", title: str(args.titre, 120) || "Tableau", markdown },
      });
    },
  },
  {
    name: "calculer",
    about: "Calcul exact. À utiliser pour tout calcul au-delà du calcul mental.",
    args: { expression: text("ex. : 3,5*(12-4)^2, sqrt(2)/3, sin(pi/6), 15% * 240 ; angles en radians") },
    required: ["expression"],
    async run(args) {
      const expression = str(args.expression, 400);
      try {
        return yes(`${expression} = ${showNumber(calculate(expression))}`);
      } catch (e) {
        return no(`Calcul impossible : ${(e as Error).message}`);
      }
    },
  },
  {
    name: "tracer_courbe",
    about: "Trace une à trois fonctions à l'écran.",
    args: { fonctions: many("ex. : f(x) = x^2 - 3x, sin(x)*exp(-x/5)"), min: num("borne gauche"), max: num("borne droite"), titre: text("titre") },
    required: ["fonctions"],
    async run(args) {
      const functions = strings(args.fonctions).slice(0, 3);
      if (!functions.length) return no("Il me faut une fonction à tracer.");
      const trig = functions.some((f) => /sin|cos|tan/.test(f));
      let min = int(args.min) ?? (trig ? -2 * Math.PI : -5);
      let max = int(args.max) ?? (trig ? 2 * Math.PI : 5);
      if (max < min) [min, max] = [max, min];
      if (max === min) max = min + 1;
      for (const f of functions) {
        try {
          const fn = compile(f);
          if (!Array.from({ length: 200 }, (_, i) => fn(min + ((max - min) * i) / 199)).some(Number.isFinite)) {
            return no(`${f} n'est définie nulle part entre ${showNumber(min)} et ${showNumber(max)}.`);
          }
        } catch (e) {
          return no(`Je ne sais pas tracer ${f} : ${(e as Error).message}`);
        }
      }
      return yes("La courbe est affichée.", { panel: { kind: "courbe", title: str(args.titre, 80) || functions.join(" · "), functions, min, max } });
    },
  },
];

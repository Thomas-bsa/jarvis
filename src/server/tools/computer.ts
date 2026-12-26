import "server-only";
import { ACTIONS, FINAL, valueFor, type ComputerAction } from "@/core/computer";
import { PAGES } from "@/core/instant";
import type { DeviceState, ToolResult } from "@/core/types";
import { choice, no, oneOf, str, text, yes, type Tool } from "./kit";

// The computer Delta is open on. The order leaves through the browser, for the companion
// that the owner has started there: the server never talks to anybody's machine.

const DAILY = ACTIONS.filter((a) => !(FINAL as readonly ComputerAction[]).includes(a));
const WORDS = { eteindre: "éteindre l'ordinateur", redemarrer: "redémarrer l'ordinateur" } as const;

/** Without a companion, nothing can be done: says why, and where to find it. */
function missing(device: DeviceState | null | undefined): ToolResult | null {
  if (device?.computer) return null;
  if (device?.phone) return no("Je n'agis que sur l'ordinateur où je suis ouvert, et ici c'est un téléphone. Un téléphone ne laisse aucune page web toucher à ses applications ni à ses réglages.");
  return {
    ...no("Il me faut le compagnon : un petit programme à lancer sur cet ordinateur. Dis-le ; le bouton affiché mène à la page qui l'explique."),
    panel: { kind: "geste", title: "Agir sur ton ordinateur", why: "Il faut d'abord y lancer le compagnon de Delta, un petit programme qui n'obéit qu'à toi.", label: "Voir comment faire", effect: { do: "page", path: PAGES.ordinateur } },
  };
}

export const computerTools: Tool[] = [
  {
    name: "ordinateur",
    about: "Agit sur l'ordinateur de la personne : musique en cours, son, luminosité, ouvrir ou fermer une application, ouvrir un de ses fichiers, état de la machine, verrouillage, veille.",
    args: {
      action: choice(DAILY, "pause : lecture ou pause ; muet : coupe ou rétablit le son ; etat : batterie, disque, mémoire"),
      valeur: text("volume, luminosite : 0 à 100, plus ou moins ; ouvrir : une application, un site connu (YouTube, Gmail…), ou « réglages » suivi de bluetooth, wifi, son, affichage, stockage, démarrage, mises à jour, batterie ou notifications ; fermer : l'application ; fichier : son nom"),
    },
    required: ["action"],
    async run(args, { device }) {
      const action = oneOf(args.action, DAILY, "etat");
      const value = valueFor(action, str(args.valeur, 100));
      if (value === null) return no(action === "volume" || action === "luminosite" ? "Il me faut un niveau entre 0 et 100, ou « plus », ou « moins »." : "Il me faut un nom.");
      return missing(device) ?? yes(action === "etat" ? "L'état de l'ordinateur s'affiche. Ne donne aucun chiffre que tu n'as pas lu." : "L'ordre est parti. Si l'ordinateur ne peut pas, tu l'apprendras aussitôt.", { effect: { do: "ordinateur", action, value } });
    },
  },
  {
    name: "ordinateur_arret",
    about: "Éteint ou redémarre l'ordinateur de la personne.",
    args: { action: choice(FINAL, "action") },
    required: ["action"],
    asks: (args, { device }) => (device?.computer ? WORDS[oneOf(args.action, FINAL, "redemarrer")] : null),
    // "Arrête" is said of so many things: here, the question is always asked.
    orders: () => false,
    async run(args, { device, sure }) {
      const action = oneOf(args.action, FINAL, "redemarrer");
      return (sure ? null : missing(device)) ?? yes(`Je vais ${WORDS[action]}.`, { effect: { do: "ordinateur", action, value: "" } });
    },
  },
];

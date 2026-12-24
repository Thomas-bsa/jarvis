import "server-only";
import { fold, find } from "@/core/text";
import { addMinutes, duration, now } from "@/core/time";
import type { Profile } from "@/core/types";
import { VOICES } from "@/core/voices";
import { db, newId } from "../db";
import { saveProfile } from "../profile";
import { searchCity } from "../sources/weather";
import { choice, int, no, num, oneOf, str, text, yes, type Tool } from "./kit";

const PAGES = { console: "/", journee: "/journee", sante: "/sante", memoire: "/memoire", protocoles: "/protocoles", reglages: "/reglages" } as const;
const SETTINGS = ["humour", "franchise", "concision", "voix", "ville", "appellation", "tutoiement"] as const;
const TRAITS = { humour: "humour", franchise: "candour", concision: "brevity" } as const;

export const deviceTools: Tool[] = [
  {
    name: "minuteur_lancer",
    about: "Lance un compte à rebours à l'écran.",
    args: { minutes: num("minutes"), secondes: num("secondes en plus"), nom: text("à quoi il sert") },
    async run(args, { profile }) {
      const total = Math.round((int(args.minutes) ?? 0) * 60 + (int(args.secondes) ?? 0));
      if (total < 1 || total > 24 * 3600) return no("Il me faut une durée entre une seconde et vingt-quatre heures.");
      const name = str(args.nom, 60) || "Minuteur";
      const id = newId();
      // The phone may be locked by then: a notification takes over (the app cancels it if it is open).
      if (total >= 90) {
        const at = addMinutes(now(profile.city.tz), Math.ceil(total / 60) + 1);
        await db.put("reminder", id, { text: `${name} : c'est terminé.`, at, repeat: "jamais", sent: null, timer: true });
      }
      return yes(`Minuteur « ${name} » lancé : ${total < 60 ? `${total} secondes` : duration(total / 60)}.`, {
        effect: { do: "minuteur", id, name, end: Date.now() + total * 1000, total },
      });
    },
  },
  {
    name: "minuteur_arreter",
    about: "Arrête un minuteur.",
    args: { nom: text("lequel, s'il y en a plusieurs") },
    run: async (args) => yes("Minuteur arrêté.", { effect: { do: "arreter-minuteur", name: str(args.nom, 60) } }),
  },
  {
    name: "camera",
    about: "Ouvre ou ferme la caméra de l'appareil pour voir ce que la personne montre.",
    args: { action: choice(["ouvrir", "fermer"], "action"), cote: choice(["arriere", "avant"], "arrière par défaut ; avant pour voir la personne") },
    required: ["action"],
    async run(args) {
      const on = args.action !== "fermer";
      return yes(on ? "J'ouvre la caméra. Attends de recevoir l'image avant de décrire quoi que ce soit." : "Caméra fermée.", {
        effect: { do: "camera", on, facing: args.cote === "avant" ? "user" : "environment" },
      });
    },
  },
  {
    name: "ecran",
    about: "Efface ce qui est affiché, ou ouvre une page de l'application.",
    args: { action: choice(["effacer", "ouvrir_page"], "action"), page: choice(Object.keys(PAGES), "page à ouvrir") },
    required: ["action"],
    async run(args) {
      if (args.action === "ouvrir_page") {
        const page = oneOf(args.page, Object.keys(PAGES) as (keyof typeof PAGES)[], "console");
        return yes("Page ouverte.", { effect: { do: "page", path: PAGES[page] } });
      }
      return yes("Écran effacé.", { effect: { do: "effacer" } });
    },
  },
  {
    name: "reglage",
    about: "Change ton caractère, ta voix ou ta façon de t'adresser à la personne.",
    args: { quoi: choice(SETTINGS, "réglage"), valeur: text("0 à 100 pour un trait ; nom de voix, « femme » ou « homme » ; ville ; appellation ; tu ou vous") },
    required: ["quoi", "valeur"],
    async run(args, { profile }) {
      const what = oneOf(args.quoi, SETTINGS, "humour");
      const value = str(args.valeur, 80);
      const change: Partial<Profile> = {};
      let said = "";
      if (what in TRAITS) {
        const n = int(value.replace("%", ""));
        if (n === null) return no("Il me faut un nombre entre 0 et 100.");
        const level = Math.min(100, Math.max(0, Math.round(n)));
        change.traits = { ...profile.traits, [TRAITS[what as keyof typeof TRAITS]]: level };
        said = `${what} réglé sur ${level} %. Applique-le dès maintenant.`;
      } else if (what === "voix") {
        const gender = /femme|feminin/.test(fold(value)) ? "f" : /homme|masculin/.test(fold(value)) ? "m" : null;
        const voice = gender ? VOICES.find((v) => v.gender === gender && v.id !== profile.voice.id) : find(VOICES, value, (v) => v.id, 0.6);
        if (!voice) return no("Je ne connais pas cette voix. La liste complète est dans les réglages.");
        change.voice = voice;
        await saveProfile(change);
        return yes(`Nouvelle voix : ${voice.label}. Dis que tu changes de voix ; la conversation reprend aussitôt.`, { effect: { do: "relancer" }, changed: true });
      } else if (what === "ville") {
        const [city] = await searchCity(value, 1);
        if (!city) return no(`Je ne connais pas de ville nommée ${value}.`);
        change.city = { name: city.name, lat: city.lat, lon: city.lon, tz: city.tz };
        said = `Ville réglée sur ${city.name} (${city.detail}).`;
      } else if (what === "appellation") {
        change.callMe = value.slice(0, 40);
        said = `Appelle désormais la personne « ${change.callMe} ».`;
      } else {
        change.tone = /^v/.test(fold(value)) ? "vous" : "tu";
        said = change.tone === "vous" ? "Vouvoie désormais la personne." : "Tutoie désormais la personne.";
      }
      await saveProfile(change);
      return yes(said, { changed: true });
    },
  },
  {
    name: "terminer",
    about: "Met fin à la conversation, après un court au revoir, quand la personne n'a plus besoin de toi.",
    run: async () => yes("La conversation se termine.", { effect: { do: "terminer" } }),
  },
];

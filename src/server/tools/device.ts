import "server-only";
import { PAGES, colourNamed, shapeNamed, type PageName } from "@/core/instant";
import { fold, find } from "@/core/text";
import { addMinutes, duration, now } from "@/core/time";
import { COLOURS, SHAPES, type Profile } from "@/core/types";
import { VOICES } from "@/core/voices";
import { db, newId } from "../db";
import { saveProfile } from "../profile";
import { searchCity } from "../sources/weather";
import { choice, int, isOff, no, num, oneOf, str, text, yes, type Tool } from "./kit";

const SETTINGS = ["humour", "franchise", "concision", "voix", "ville", "appellation", "tutoiement", "couleur", "forme", "concentration", "langue", "ecoute"] as const;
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
    about: "La caméra de l'appareil : voir ce que la personne montre, en petit ou en plein écran (vision), ou garder une photo.",
    args: { action: choice(["ouvrir", "vision", "photo", "fermer"], "action"), cote: choice(["arriere", "avant", "les_deux"], "arrière par défaut ; avant pour voir la personne") },
    required: ["action"],
    async run(args) {
      if (args.action === "photo") return yes("La photo est prise et enregistrée sur l'appareil, si la caméra était ouverte.", { effect: { do: "photo" } });
      if (args.action === "fermer") return yes("Caméra fermée.", { effect: { do: "camera", on: false, facing: "environment" } });
      const facing = args.cote === "avant" ? "user" : args.cote === "les_deux" ? "both" : "environment";
      const wait = "J'ouvre la caméra. Attends de recevoir l'image avant de décrire quoi que ce soit.";
      if (args.action === "vision" || facing === "both") return yes(wait, { effect: { do: "vision", on: true, facing } });
      return yes(wait, { effect: { do: "camera", on: true, facing } });
    },
  },
  {
    name: "appareil",
    about: "Agit sur l'appareil : volume de ta voix, lampe torche, batterie, vibration.",
    args: { quoi: choice(["volume", "torche", "batterie", "vibrer"], "quoi"), valeur: text("volume : 0 à 100, plus ou moins ; torche : oui ou non") },
    required: ["quoi"],
    async run(args, { device }) {
      const value = str(args.valeur, 40);
      if (args.quoi === "batterie") {
        if (!device || device.battery === null) return no("Ce navigateur ne dit pas combien il reste de batterie (c'est toujours le cas sur iPhone).");
        return yes(`Il reste ${device.battery} %${device.charging ? ", l'appareil se recharge" : ""}.`);
      }
      if (args.quoi === "vibrer") return yes("L'appareil vibre.", { effect: { do: "vibrer" } });
      if (args.quoi === "torche") {
        const on = !isOff(args.valeur);
        return yes(on ? "J'allume la lampe. Si l'appareil refuse, tu l'apprendras aussitôt." : "Lampe éteinte.", { effect: { do: "torche", on } });
      }
      const step = /^(?:plus|monte\w*|augmente\w*|\+)/.test(fold(value) || value) ? 20 : /^(?:moins|baisse\w*|descend\w*|diminue\w*|-)/.test(fold(value) || value) ? -20 : 0;
      const to = int(value.replace(/[%\s]/g, ""));
      if (!step && to === null) return yes(`Ta voix est à ${device?.volume ?? 100} %.`);
      const next = Math.min(100, Math.max(0, step ? (device?.volume ?? 100) + step : to!));
      return yes(`Ta voix passe à ${next} %. Elle ne change que toi, pas le reste de l'appareil.`, { effect: { do: "volume", to: next } });
    },
  },
  {
    name: "presse_papiers",
    about: "Copie un texte pour la personne, ou reçoit ce qu'elle a copié.",
    unlogged: ["texte"],
    args: { action: choice(["copier", "recevoir"], "action"), texte: text("ce qu'il faut copier") },
    required: ["action"],
    async run(args) {
      if (args.action === "recevoir") {
        return yes("Un bouton « Coller ici » est affiché : le navigateur exige que la personne le touche. Dis-le, et attends.", { panel: { kind: "coller", title: "Ce que tu as copié" } });
      }
      const words = str(args.texte, 20000);
      if (!words) return no("Il me faut le texte à copier.");
      return yes("Le texte est affiché et copié. Si le navigateur a refusé, le bouton « Copier » est juste dessous.", { panel: { kind: "copie", title: "À coller où tu veux", text: words } });
    },
  },
  {
    name: "ecran",
    about: "L'affichage : l'effacer, ouvrir une page de l'application, passer en plein écran, ou en petite fenêtre au-dessus des autres (ordinateur).",
    args: {
      action: choice(["effacer", "ouvrir_page", "plein_ecran", "petite_fenetre", "affichage_normal"], "action"),
      page: choice(Object.keys(PAGES), "page à ouvrir"),
    },
    required: ["action"],
    async run(args, { device }) {
      const touch = "Le navigateur peut réclamer un geste : dans ce cas un bouton s'affiche, dis de le toucher.";
      switch (args.action) {
        case "ouvrir_page":
          return yes("Page ouverte.", { effect: { do: "page", path: PAGES[oneOf(args.page, Object.keys(PAGES) as PageName[], "console")] } });
        case "plein_ecran":
          return yes(touch, { effect: { do: "plein-ecran", on: true } });
        case "affichage_normal":
          return yes("Affichage normal.", { effect: { do: "plein-ecran", on: false } });
        case "petite_fenetre":
          if (device?.phone) return no("La petite fenêtre n'existe que sur un ordinateur, avec Chrome ou Edge.");
          return yes(touch, { effect: { do: "fenetre", on: true } });
      }
      return yes("Écran effacé.", { effect: { do: "effacer" } });
    },
  },
  {
    name: "reglage",
    about: "Change ton caractère, ta voix, ton apparence ou ta façon de t'adresser à la personne.",
    args: {
      quoi: choice(SETTINGS, "réglage"),
      valeur: text(`0 à 100 pour un trait ; nom de voix, « femme » ou « homme » ; ville ; appellation ; tu ou vous ; couleur : ${COLOURS.join(", ")} ; forme : ${SHAPES.join(", ")} ; concentration (une petite étape à la fois) : oui ou non ; langue : français, ou toutes ; ecoute : moi (n'entendre que la voix de la personne) ou tous`),
    },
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
      } else if (what === "couleur") {
        const colour = colourNamed(value);
        if (!colour) return no(`Mes couleurs sont : ${COLOURS.join(", ")}.`);
        change.look = { ...profile.look, colour };
        said = `Ta lumière est maintenant couleur ${colour}.`;
      } else if (what === "forme") {
        const shape = shapeNamed(value);
        if (!shape) return no("Je peux prendre la forme du delta, d'un orbe ou d'un visage.");
        change.look = { ...profile.look, shape };
        said = { delta: "Tu as repris la forme du delta.", orbe: "Tu es maintenant un orbe.", visage: "Tu as maintenant un visage." }[shape];
      } else if (what === "concentration") {
        change.focus = !isOff(value);
        said = change.focus ? "Mode concentration : dès maintenant, une seule petite étape à la fois, trois phrases courtes au plus, et on demande si on passe à la suite." : "Mode concentration terminé : parle comme d'habitude.";
      } else if (what === "langue") {
        change.tongue = /^(?:fr|francais)/.test(fold(value)) ? "fr" : "auto";
        await saveProfile(change);
        return yes(change.tongue === "fr" ? "Tu ne parles plus que français. La conversation reprend aussitôt." : "Tu réponds désormais dans la langue où l'on te parle. La conversation reprend aussitôt.", { effect: { do: "relancer" }, changed: true });
      } else if (what === "ecoute") {
        const only = !/tous|tout|monde|non|autre/.test(fold(value));
        return yes(only ? "Dès maintenant tu n'entends que cette voix. Si l'appareil ne la connaît pas encore, un bouton s'affiche pour l'apprendre." : "Tu entends de nouveau tout le monde.", { effect: { do: "ecoute", only } });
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

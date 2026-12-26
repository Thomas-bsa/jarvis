import { PAGES } from "./instant";

// What Delta has learnt, newest first. The first entry is announced on the console until it is read.

export interface Novelty {
  title: string;
  text: string;
  /** To try it at once: a sentence for Delta, or the page where it is set. */
  say?: string;
  path?: string;
}
export interface Release {
  id: string;
  date: string;
  title: string;
  items: Novelty[];
}

export const RELEASES: Release[] = [
  {
    id: "2026-12-26",
    date: "2026-12-26",
    title: "De nouveaux pouvoirs",
    items: [
      { title: "Tout Internet", text: "Delta cherche sur le web, lit les pages et cite ses sources. Pour un vrai dossier, demande une recherche approfondie : le rapport arrive en quelques minutes.", say: "Cherche sur le web les découvertes scientifiques de la semaine." },
      { title: "Des veilles", text: "« Préviens-moi quand… » : Delta surveille une page ou un sujet, et te prévient le jour où ça change.", path: "/protocoles" },
      { title: "Gmail", text: "Lire, chercher, préparer une réponse. Rien ne part sans que tu dises oui.", path: "/reglages#google" },
      { title: "Telegram", text: "Écris ou parle à Delta depuis Telegram, et reçois-y tes rappels.", path: "/reglages#telegram" },
      { title: "Tes documents", text: "PDF, Word, Excel, photos : donne-les à Delta, qui les lit, les retient et les retrouve.", path: PAGES.documents },
      { title: "Le mode Vision", text: "La caméra en plein écran : lire un texte, le traduire, reconnaître un objet, d'un bouton ou d'un signe de la main.", say: "Ouvre le mode Vision" },
      { title: "Ta voix, et pas une autre", text: "Lis trois phrases : Delta te reconnaît et peut laisser les autres sans réponse. Ton empreinte reste sur l'appareil.", path: PAGES.voix },
      { title: "Des ordres sans attente", text: "Minuteur, volume, lampe, calculs, pages : ton appareil les exécute aussitôt, sans consommer de demandes.", say: "Minuteur de 1 minute" },
      { title: "Des protocoles qui se déclenchent", text: "Avec ta phrase (« Je rentre »), au lever du soleil, avant un rendez-vous, ou depuis un raccourci Siri.", path: "/protocoles" },
      { title: "Une apparence à ton goût", text: "Sept couleurs, et trois formes : le delta, l'orbe ou le visage.", say: "Montre ton visage" },
      { title: "Mode concentration, interprète", text: "Une petite étape à la fois quand l'esprit se disperse, et la traduction en direct entre deux personnes.", say: "Sois mon interprète en anglais" },
      { title: "Ton ordinateur obéit", text: "Musique, son, luminosité, applications, fichiers, verrouillage : lance le compagnon sur ton ordinateur, et Delta s'en occupe.", path: PAGES.ordinateur },
      { title: "Une IA de secours", text: "Quand les demandes gratuites de Gemini sont épuisées, Delta continue avec une autre IA.", path: "/reglages#secours" },
      { title: "Un autre appareil en un instant", text: "Vise un code avec ton téléphone pour y ouvrir Delta, sans rien taper.", path: "/reglages#acces" },
      { title: "Tout est écrit", text: "Le journal garde la trace de chaque action, et ce qui supprime ou envoie demande toujours ton accord.", path: PAGES.journal },
    ],
  },
  {
    id: "2026-12-24",
    date: "2026-12-24",
    title: "Une vraie mémoire",
    items: [
      { title: "D'une conversation à l'autre", text: "Delta garde ce que vous vous êtes dit, s'en sert, et reprend là où vous en étiez.", path: PAGES.memoire },
      { title: "Google Agenda", text: "Tes rendez-vous dans les deux sens : ce que tu ajoutes ici arrive dans Google, et l'inverse.", path: "/reglages#google" },
      { title: "Google Health", text: "Sommeil, pas, cœur, sport, poids : tes mesures, et ce qu'elles racontent.", path: "/reglages#google" },
    ],
  },
];

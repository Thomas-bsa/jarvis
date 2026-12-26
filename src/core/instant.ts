import { valueFor, type ComputerAction } from "./computer";
import { calculate, pretty, showNumber } from "./math";
import { capital, fold } from "./text";
import { COLOURS, SHAPES, type Colour, type Shape } from "./types";

// Orders that the device understands and carries out by itself, at once and without asking
// anyone: they cost nothing, and work when the network or Gemini does not. The whole
// sentence must be the order: "mets le volume à 50", not "le volume du livre".

export type Order =
  | { do: "minuteur"; seconds: number; name: string }
  | { do: "arreter-minuteur" }
  | { do: "heure" }
  | { do: "date" }
  | { do: "batterie" }
  | { do: "volume"; to?: number; by?: number }
  | { do: "torche"; on: boolean }
  | { do: "plein-ecran"; on: boolean }
  | { do: "page"; page: PageName }
  | { do: "vision"; on: boolean }
  | { do: "photo" }
  | { do: "couleur"; colour: Colour }
  | { do: "forme"; shape: Shape }
  | { do: "concentration"; on: boolean }
  /** Hear the owner alone, or anyone. */
  | { do: "ecoute"; only: boolean }
  | { do: "effacer" }
  | { do: "terminer" }
  | { do: "calcul"; expression: string; result: string }
  | { do: "hasard"; what: "piece" | "de" }
  | { do: "aide" }
  | { do: "visite" }
  /** For the computer itself: only where its companion is known. */
  | { do: "ordinateur"; action: ComputerAction; value: string };

export const PAGES = {
  console: "/", journee: "/journee", sante: "/sante", memoire: "/memoire", documents: "/memoire?vue=documents", notes: "/memoire?vue=notes",
  protocoles: "/protocoles", journal: "/journal", nouveautes: "/nouveautes", reglages: "/reglages", voix: "/reglages#ma-voix", ordinateur: "/reglages#ordinateur",
} as const;
export type PageName = keyof typeof PAGES;

const PAGE_NAMES: Record<string, PageName> = {
  console: "console", accueil: "console", "ecran d accueil": "console",
  journee: "journee", "ma journee": "journee", agenda: "journee", calendrier: "journee", listes: "journee", "mes listes": "journee", "liste de courses": "journee",
  sante: "sante", "ma sante": "sante", sommeil: "sante",
  memoire: "memoire", souvenirs: "memoire", documents: "documents", "mes documents": "documents", notes: "notes", "mes notes": "notes",
  protocoles: "protocoles", "mes protocoles": "protocoles", routines: "protocoles", veilles: "protocoles", connexions: "protocoles",
  journal: "journal", historique: "journal", nouveautes: "nouveautes", reglages: "reglages", parametres: "reglages", preferences: "reglages",
};

const UNITS: Record<string, number> = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13,
  quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100, cents: 100,
};

/** "vingt cinq", "soixante quinze", "quatre vingt dix", "45". Null when it is not a number. */
export function numberIn(words: string): number | null {
  const t = words.trim();
  if (/^\d{1,4}$/.test(t)) return Number(t);
  let total = 0;
  let seen = false;
  for (const w of t.replace(/vingts/g, "vingt").split(" ")) {
    if (w === "et") continue;
    if (!Object.hasOwn(UNITS, w)) return null;
    const n = UNITS[w];
    // "quatre vingt" and "deux cents" multiply; everything else adds up.
    if (seen && ((n === 20 && total === 4) || (n === 100 && total > 1 && total < 10))) total *= n;
    else total += n;
    seen = true;
  }
  return seen ? total : null;
}

/** "10 minutes", "une heure et demie", "un quart d heure", "2 min 30". In seconds. */
export function lengthIn(words: string): number | null {
  const t = words.replace(/(\d)([a-z])/g, "$1 $2").replace(/([a-z])(\d)/g, "$1 $2").trim();
  const fixed: Record<string, number> = { "un quart d heure": 900, "quart d heure": 900, "trois quarts d heure": 2700, "3 quarts d heure": 2700, "une demi heure": 1800, "demi heure": 1800, "une demie heure": 1800, "une demi minute": 30, "une demie minute": 30 };
  if (Object.hasOwn(fixed, t)) return fixed[t];
  const m = /^(?:(.+?) (?:heures?|h))?(?: ?(?:et )?(demie?|quart|un quart))?(?: ?(?:et )?(.+?) (?:minutes?|min|mn))?(?: ?(?:et )?(demie?))?(?: ?(?:et )?(.+?)(?: (?:secondes?|sec|s))?)?$/.exec(t);
  if (!m) return null;
  const [, h, part, min, half, rest] = m;
  if (!h && !min && !/ (?:secondes?|sec|s)$/.test(t)) return null;
  const read = (x: string | undefined) => (x ? numberIn(x) : 0);
  const [hours, minutes, last] = [read(h), read(min), read(rest)];
  if (hours === null || minutes === null || last === null) return null;
  // "une heure trente" speaks of minutes, "deux minutes trente" of seconds.
  const tail = last * (min || / (?:secondes?|sec|s)$/.test(t) ? 1 : 60);
  const total = hours * 3600 + (part ? (part.startsWith("demi") ? 1800 : 900) : 0) + minutes * 60 + (half ? 30 : 0) + tail;
  return total >= 1 && total <= 86400 ? total : null;
}

/** Politeness, and the name. */
const bare = (said: string) => {
  let t = fold(said);
  for (let before = ""; before !== t; ) {
    before = t;
    t = t
      .replace(/^(?:ok|okay|dis|hey|he|alors|bon|et|oui|delta|bonjour|bonsoir|stp|s il te plait|s il vous plait|est ce que|je veux que|je voudrais que|j aimerais que) /, "")
      .replace(/^(?:tu peux|tu pourrais|peux tu|pourrais tu|vous pouvez|pouvez vous|tu veux bien|veux tu(?: bien)?|je veux|je voudrais) (?!dire)/, "")
      .replace(/ (?:stp|svp|s il te plait|s il vous plait|merci|delta|maintenant|tout de suite)$/, "")
      .replace(/^me /, "");
  }
  return t;
};

/** The same order, whatever the politeness, the accents and the punctuation. */
export const sameWords = (a: string, b: string) => Boolean(a.trim()) && bare(a) === bare(b);

/** The words behind a folded extract, as they were really said: "pates" was "pâtes". */
function asSaid(raw: string, folded: string): string {
  const words = [...raw.matchAll(/[\p{L}\p{M}\p{N}]+/gu)];
  for (let from = words.length - 1; from >= 0; from--)
    for (let to = from; to < words.length; to++) {
      const part = raw.slice(words[from].index, words[to].index + words[to][0].length);
      if (fold(part) === folded) return part;
    }
  return folded;
}

const ON = "(?:allume[rsz]?|active[rsz]?|ouvre[rsz]?|ouvrir|mets?|mettez|mettre|lance[rsz]?|demarre[rsz]?|passe[rsz]?(?: en| au)?|affiche[rsz]?)";
const OFF = "(?:eteins|eteindre|eteignez|desactive[rsz]?|coupe[rsz]?|ferme[rsz]?|quitte[rsz]?|sors(?: du| de)?|enleve[rsz]?|arrete[rsz]?)";
const the = "(?:l |le |la |les |ma |mon |mes |du |de la |de l |en |au )?";

const is = (t: string, source: string) => new RegExp(`^(?:${source})$`).exec(t);

const COLOUR_NAMES: Record<string, Colour> = {
  glace: "glace", bleu: "glace", bleue: "glace", ambre: "ambre", orange: "ambre", or: "ambre", rubis: "rubis", rouge: "rubis", emeraude: "emeraude", vert: "emeraude", verte: "emeraude",
  amethyste: "amethyste", violet: "amethyste", violette: "amethyste", mauve: "amethyste", rose: "rose", platine: "platine", blanc: "platine", blanche: "platine", argent: "platine",
};
const SHAPE_NAMES: Record<string, Shape> = { delta: "delta", triangle: "delta", orbe: "orbe", sphere: "orbe", boule: "orbe", globe: "orbe", visage: "visage", tete: "visage", humain: "visage", humanoide: "visage" };

export const colourNamed = (word: string): Colour | null => COLOUR_NAMES[fold(word)] ?? COLOURS.find((c) => c === fold(word)) ?? null;
export const shapeNamed = (word: string): Shape | null => SHAPE_NAMES[fold(word)] ?? SHAPES.find((s) => s === fold(word)) ?? null;

/** What people call the machine they are sitting at. */
const PC = "(?:(?:l |mon |cet |le |du |de l |de mon |sur l |sur mon |sur le )?(?:ordinateur|ordi|pc|mac|portable))";
const TUNE = "(?:musique|chanson|piste|morceau|titre|video|film|lecture)";
/** Said without "l'application…", these are clear enough. */
const APPS: Record<string, string> = {
  youtube: "YouTube", netflix: "Netflix", "prime video": "Prime Video", twitch: "Twitch", spotify: "Spotify", deezer: "Deezer", gmail: "Gmail", "google maps": "Google Maps",
  "google drive": "Google Drive", "google photos": "Google Photos", whatsapp: "WhatsApp", word: "Word", excel: "Excel", powerpoint: "PowerPoint", outlook: "Outlook", onenote: "OneNote",
  teams: "Teams", zoom: "Zoom", discord: "Discord", steam: "Steam", vlc: "VLC", chrome: "Chrome", firefox: "Firefox", edge: "Edge", safari: "Safari", photoshop: "Photoshop",
  "bloc notes": "Bloc-notes", calculatrice: "Calculatrice", "explorateur de fichiers": "Explorateur de fichiers",
};
export const PANES = ["bluetooth", "wifi", "son", "affichage", "stockage", "démarrage", "mises à jour", "batterie", "notifications"] as const;

/** Orders for the computer, once its companion is there to hear them. */
function forComputer(t: string, raw: string): Order | null {
  const order = (action: ComputerAction, said = ""): Order | null => {
    const value = valueFor(action, said);
    return value === null ? null : { do: "ordinateur", action, value };
  };
  if (is(t, `(?:mets?|mettez|mettre|passe[rz]?) (?:la |le |ma |mon )?(?:${TUNE}|son|spotify|youtube|netflix) (?:en|sur) pause|(?:pause|arrete[rz]?|coupe[rz]?|stoppe[rz]?|stop|reprends|reprenez|relance[rz]?|remets|remettez) (?:la |le |ma |mon )?${TUNE}`)) return order("pause");
  if (is(t, `(?:(?:mets?|passe[rz]?|joue[rz]?|lance[rz]?)(?: a| au)? ?(?:la |le |l )?)?${TUNE} suivante?|(?:change[rz]?|passe[rz]?)(?: de| cette| ce| la| le) ?${TUNE}`)) return order("suivant");
  if (is(t, `(?:(?:mets?|remets|passe[rz]?|joue[rz]?|lance[rz]?|reviens)(?: a| au)? ?(?:la |le |l )?)?${TUNE} precedente?`)) return order("precedent");

  const level = is(t, `(?:(?:mets?|mettez|regle[rz]?|passe[rz]?|monte[rz]?|baisse[rz]?|descends) )?(?:le |la )?(?:(?:volume|son) ${PC}|(luminosite)(?: (?:de l ecran|${PC}))?) (?:a |sur |jusqu a )?(.+?)(?: pour ?cent| pourcent)?`);
  if (level) {
    const word = level[2];
    const n = /^(?:fond|(?:au |le )?max(?:imum)?)$/.test(word) ? 100 : /^(?:la )?moitie$/.test(word) ? 50 : numberIn(word);
    if (n !== null && n <= 100) return order(level[1] ? "luminosite" : "volume", String(n));
  }
  const more = is(t, `(?:monte[rz]?|augmente[rz]?)(?: un peu)? (?:le |la )?(?:(?:volume|son) ${PC}|(luminosite)(?: (?:de l ecran|${PC}))?)(?: un peu)?`);
  if (more) return order(more[1] ? "luminosite" : "volume", "plus");
  const less = is(t, `(?:baisse[rz]?|diminue[rz]?|descends|reduis)(?: un peu)? (?:le |la )?(?:(?:volume|son) ${PC}|(luminosite)(?: (?:de l ecran|${PC}))?)(?: un peu)?`);
  if (less) return order(less[1] ? "luminosite" : "volume", "moins");
  if (is(t, `(?:coupe[rz]?|enleve[rz]?|remets|retablis) (?:le )?son ${PC}|(?:mets?|mettez) ${PC} en (?:muet|sourdine|silencieux)`)) return order("muet");

  if (is(t, `(?:verrouille[rz]?|bloque[rz]?|ferme[rz]?) (?:${PC}|(?:la |ma )session|l ecran)`)) return order("verrouiller");
  if (is(t, `(?:mets?|mettez|mettre) ${PC} en veille|(?:endors|mets? en veille) ${PC}`)) return order("veille");
  if (is(t, `comment (?:va|se porte) ${PC}|(?:(?:quel est|donne|montre)(?: moi)? )?(?:l )?etat ${PC}`)) return order("etat");

  const pane = is(t, `(?:ouvre[rz]?|ouvrir|montre[rz]?(?: moi)?|affiche[rz]?(?: moi)?) (?:les |la page des )?(?:reglages|parametres) (?:du |de la |de l |des |de |d )?(.+?)(?: ${PC})?`);
  const named = pane && PANES.find((p) => fold(p) === pane[1].replace("wi fi", "wifi"));
  if (named) return order("ouvrir", `réglages ${named}`);

  // The name itself is taken from what was really said, accents and all.
  const file = /(?:^|\s)(?:ouvre[sz]?|ouvrir|lance|montre(?:-moi)?)\s+(?:le|mon)\s+fichier\s+(?:nommé\s+|appelé\s+)?(.{2,80}?)[\s.!?]*$/i.exec(raw);
  if (file) return order("fichier", file[1]);
  const app = /(?:^|\s)(ouvre[sz]?|ouvrir|lance[sz]?|démarre[sz]?|ferme[sz]?|quitte[sz]?)\s+(?:l['’]\s*appli(?:cation)?|le\s+(?:logiciel|programme|jeu))\s+(.{2,60}?)(?:\s+sur\s+(?:l['’]|mon\s+|le\s+)?(?:ordinateur|ordi|pc|mac))?[\s.!?]*$/i.exec(raw);
  if (app) return order(/^(?:ferme|quitte)/i.test(app[1]) ? "fermer" : "ouvrir", app[2]);
  const known = is(t, `(ouvre[rz]?|ouvrir|lance[rz]?|demarre[rz]?|ferme[rz]?|quitte[rz]?) (?:la |le |l )?(.+?)(?: ${PC})?`);
  if (known && Object.hasOwn(APPS, known[2])) return order(/^(?:ferme|quitte)/.test(known[1]) ? "fermer" : "ouvrir", APPS[known[2]]);
  return null;
}

/** `computer`: its companion is known here, and may be given orders. */
export function instant(said: string, computer = false): Order | null {
  const raw = said.trim();
  if (!raw || raw.length > 120) return null;
  const t = bare(raw);

  if (is(t, "(?:quelle heure est il|il est quelle heure|c est quelle heure|l heure|donne(?: moi)? l heure|quelle heure)")) return { do: "heure" };
  if (is(t, "(?:quel jour (?:sommes nous|on est|est on|est ce)|on est quel jour|on est le combien|quelle (?:est la )?date(?: d aujourd hui| du jour)?|la date|c est quel jour|quelle date (?:sommes nous|est on|on est))")) return { do: "date" };
  if (is(t, `(?:combien (?:il me |me |il )?reste(?: t il)? de batterie|(?:il me |il )?reste combien de batterie|combien de batterie(?: (?:il me |me |il )?reste.*)?|niveau (?:de|de la) batterie|etat de la batterie|(?:quel est )?${the}niveau de (?:la )?batterie|batterie)`)) return { do: "batterie" };

  const timer = /^(?:(?:mets?|mettez|mettre|lance[rz]?|demarre[rz]?|regle[rz]?|programme[rz]?|fais|cree[rz]?)(?: moi)? )?(?:un |le )?(?:minuteur|minuterie|compte a rebours|timer|chrono) (?:de |d |pour |a )?(.+)$/.exec(t);
  if (timer) {
    const [, length, name = ""] = /^(.+?)(?: (?:pour|nomme|appele|intitule) (?:les |le |la |l |des |du |de la |de l |mon |ma |mes )?(.{2,40}))?$/.exec(timer[1]) ?? [];
    const seconds = length ? lengthIn(length) : null;
    if (seconds) return { do: "minuteur", seconds, name: name && capital(asSaid(raw, name)) };
  }
  if (is(t, "(?:arrete[rz]?|annule[rz]?|coupe[rz]?|stoppe[rz]?|stop|supprime[rz]?|eteins|enleve[rz]?) (?:le |les |tous les |mon |ma |la )?(?:minuteurs?|minuterie|comptes? a rebours|timers?|chrono|alarme|sonnerie)")) return { do: "arreter-minuteur" };

  const volume = is(t, `(?:(?:mets?|mettez|regle[rz]?|passe[rz]?|monte[rz]?|baisse[rz]?|descends) )?(?:le |ton |la |ta )?(?:volume|son|voix) (?:a |sur |jusqu a )?(.+?)(?: pour ?cent| pourcent)?`);
  if (volume) {
    const word = volume[1];
    if (/^(?:fond|(?:au |le )?max(?:imum)?)$/.test(word)) return { do: "volume", to: 100 };
    if (/^(?:(?:au |le )?min(?:imum)?)$/.test(word)) return { do: "volume", to: 10 };
    if (/^(?:la )?moitie$/.test(word)) return { do: "volume", to: 50 };
    const n = numberIn(word);
    if (n !== null && n <= 100) return { do: "volume", to: n };
  }
  if (is(t, "(?:monte[rz]?|augmente[rz]?|pousse[rz]?)(?: un peu)? (?:le |ton |la |ta )?(?:volume|son|voix)(?: un peu)?|(?:parle[rz]? |mets? )?(?:un peu )?plus (?:fort|haut)|volume plus|plus de (?:son|volume)")) return { do: "volume", by: 20 };
  if (is(t, "(?:baisse[rz]?|diminue[rz]?|descends|reduis)(?: un peu)? (?:le |ton |la |ta )?(?:volume|son|voix)(?: un peu)?|(?:parle[rz]? |mets? )?(?:un peu )?moins (?:fort|haut)|(?:parle[rz]? )?plus (?:bas|doucement)|volume moins|moins de (?:son|volume)")) return { do: "volume", by: -20 };

  const torch = "(?:torche|lampe torche|lampe de poche|lampe du telephone|flash)";
  if (is(t, `${ON} ${the}${torch}|${torch}`)) return { do: "torche", on: true };
  if (is(t, `${OFF} ${the}${torch}`)) return { do: "torche", on: false };

  if (is(t, `(?:${ON} )?${the}plein ecran`)) return { do: "plein-ecran", on: true };
  if (is(t, `${OFF} ${the}plein ecran`)) return { do: "plein-ecran", on: false };

  if (is(t, `(?:${ON} )?${the}(?:mode )?vision`)) return { do: "vision", on: true };
  if (is(t, `${OFF} ${the}(?:mode )?vision`)) return { do: "vision", on: false };

  if (is(t, "(?:prends?|prenez|prendre|fais|enregistre[rz]?|garde[rz]?) (?:une |la |cette |en )?photo(?: de (?:ca|cela|ceci))?|photo")) return { do: "photo" };

  if (is(t, `(?:${ON} )?${the}(?:mode )?(?:concentration|focus|tdah)`)) return { do: "concentration", on: true };
  if (is(t, `${OFF} ${the}(?:mode )?(?:concentration|focus|tdah)`)) return { do: "concentration", on: false };

  const colour = is(t, "(?:mets? toi|passe|change|deviens|mets?|choisis)(?: la | ta )?(?: ?couleur| ?lumiere)?(?: en| a| sur| pour)?(?: le| la| l| du| de l)?(?: ?couleur)? ([a-z]+)");
  if (colour && Object.hasOwn(COLOUR_NAMES, colour[1])) return { do: "couleur", colour: COLOUR_NAMES[colour[1]] };
  const shape = is(t, "(?:mets? toi|passe|change|deviens|prends|mets?|montre(?: moi)?)(?: la | ta | ton )?(?: ?forme| ?apparence)?(?: en| a| sur| d| de| pour)?(?: un| une| le| la| l| ton)? ([a-z]+)");
  if (shape && Object.hasOwn(SHAPE_NAMES, shape[1])) return { do: "forme", shape: SHAPE_NAMES[shape[1]] };

  const page = is(t, `(?:ouvre[rz]?|ouvrir|va|vas|aller|montre[rz]?(?: moi)?|affiche[rz]?(?: moi)?|retourne|reviens)(?: a| au| aux| sur| dans| vers)? ?(?:la page |l onglet |la |le |les |l )?(?:page )?(.+)`);
  if (page && Object.hasOwn(PAGE_NAMES, page[1])) return { do: "page", page: PAGE_NAMES[page[1]] };

  if (is(t, "(?:apprends|apprenez|apprendre|enregistre[rz]?|memorise[rz]?|reconnais|reconnaissez|reconnaitre)(?: a reconnaitre)? ma voix")) return { do: "page", page: "voix" };
  if (is(t, "(?:n ecoute|n ecoutez|ne reponds?|ne repondez|n obeis) (?:plus )?(?:qu a moi|que moi|qu a ma voix|que ma voix)|(?:ecoute|reponds?|obeis)(?: a)? (?:seulement|uniquement) (?:a )?(?:moi|ma voix)")) return { do: "ecoute", only: true };
  if (is(t, "(?:ecoute[rz]?|reponds|repondez|obeis)(?: de nouveau)?(?: a)? tout le monde")) return { do: "ecoute", only: false };

  if (is(t, "(?:efface[rz]?|nettoie|vide[rz]?|range[rz]?) (?:l |ton |ce qui est (?:affiche )?(?:a |sur )?(?:l )?)ecran|efface tout ce qui est affiche")) return { do: "effacer" };
  if (is(t, "(?:au revoir|a plus tard|a plus|bonne nuit|c est tout|ce sera tout|merci c est tout|stop|tais toi|silence|mets? toi en veille|dors|va dormir|endors toi|rendors toi)")) return { do: "terminer" };
  if (is(t, "(?:(?:fais|lance[rz]?|commence[rz]?|refais|montre)(?: moi)? )?(?:la |une )?visite(?: guidee)?(?: de delta)?")) return { do: "visite" };
  if (is(t, "(?:quoi de neuf (?:chez toi|dans delta)|quelles sont (?:tes|les) nouveautes|(?:tes|les) nouveautes|qu as tu appris(?: de nouveau)?|qu est ce que tu as appris(?: de nouveau)?)")) return { do: "page", page: "nouveautes" };
  if (is(t, "(?:lance[rz]?|tire[rz]?|fais|joue[rz]?)(?: moi)? (?:une piece|un pile ou face|a? ?pile ou face)|pile ou face")) return { do: "hasard", what: "piece" };
  if (is(t, "(?:lance[rz]?|jette|fais rouler)(?: moi)? (?:un|le) de")) return { do: "hasard", what: "de" };
  if (is(t, "(?:aide|aide moi|que sais tu faire|qu est ce que tu sais faire|que peux tu faire|qu est ce que tu peux faire|tes commandes|quelles sont tes commandes)")) return { do: "aide" };
  return (computer ? forComputer(t, raw) : null) ?? sum(raw);
}

/** "12 x 7", "combien font 3,5 + 2 ?", "15 % de 240", "racine de 144". */
function sum(raw: string): Order | null {
  const asked = raw
    .replace(/^\s*(?:dis[- ]moi\s+)?(?:combien\s+(?:font|fait|ça fait|ca fait)|ça fait combien|calcule[rz]?|que\s+(?:font|vaut|valent))\s+/i, "")
    .replace(/[\s?=!.]+$/, "")
    .replace(/(\d|\))\s*(?:fois|x)\s*(?=[\d(])/gi, "$1*")
    .replace(/(\d|\))\s*divisés?\s+par\s*(?=[\d(])/gi, "$1/")
    .replace(/(\d|\))\s+plus\s+(?=[\d(])/gi, "$1+")
    .replace(/(\d|\))\s+moins\s+(?=[\d(])/gi, "$1-")
    .replace(/(\d)\s*(?:%|pour\s?cents?)\s+de\s+(?=\d)/gi, "$1%*")
    .replace(/(?:la\s+)?racine\s+(?:carrée\s+)?de\s+(\d+(?:[.,]\d+)?)/gi, "sqrt($1)")
    .replace(/(\d)\s+au\s+carré/gi, "$1^2")
    .replace(/(\d)\s+au\s+cube/gi, "$1^3");
  // Only numbers and signs, and at least one thing to do with them. A date is not a sum.
  if (!/^(?:sqrt|[\d\s.,()+\-*/×÷·^%²³√])+$/.test(asked) || !/\d/.test(asked) || !/[+\-*/×÷·^%²³√]|sqrt/.test(asked.replace(/^\s*-/, ""))) return null;
  if (/^\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?$/.test(asked.trim()) || /^0\d(?:[\s.-]?\d{2}){4}$/.test(asked.trim())) return null;
  try {
    const value = calculate(asked);
    return Number.isFinite(value) ? { do: "calcul", expression: pretty(asked).replace(/·/g, "×"), result: showNumber(value) } : null;
  } catch {
    return null;
  }
}

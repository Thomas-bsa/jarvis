import { PAGES } from "./instant";
import { fold } from "./text";

// Everything that can be asked, in the words to say it. The palette lists it, and searches it.

export interface Command {
  label: string;
  /** What is written to Delta, when the label is not the sentence itself. */
  say?: string;
  /** Opens a page instead. */
  path?: string;
  /** Only the beginning of a sentence: the owner finishes it. */
  open?: true;
  /** Other words that must find it. */
  also?: string;
}

export type GroupId = "aussitot" | "ordinateur" | "protocoles" | "journee" | "memoire" | "web" | "courrier" | "apprendre" | "delta" | "pages";
export interface Group {
  id: GroupId;
  title: string;
  items: Command[];
}

const section = (id: string) => `/reglages#${id}`;

export const GROUPS: Group[] = [
  { id: "protocoles", title: "Tes protocoles", items: [] },
  {
    id: "journee",
    title: "Ta journée",
    items: [
      { label: "Qu'est-ce que j'ai aujourd'hui ?", also: "agenda rendez-vous planning" },
      { label: "Qu'est-ce que j'ai cette semaine ?", also: "agenda rendez-vous planning" },
      { label: "Par quoi je commence ?", say: "Regarde mon agenda, mes rappels et mes listes, et dis-moi par quoi commencer.", also: "priorité faire tâches organiser" },
      { label: "Ajoute à mon agenda :", open: true, also: "rendez-vous événement google créer" },
      { label: "Rappelle-moi de", open: true, also: "rappel notification alerte" },
      { label: "Ajoute à mes courses :", open: true, also: "liste achats" },
      { label: "Ajoute à mes tâches :", open: true, also: "liste faire todo" },
      { label: "Quel temps fera-t-il demain ?", also: "météo pluie température" },
      { label: "Comment ai-je dormi cette nuit ?", also: "santé sommeil google fit montre" },
      { label: "Combien de pas ai-je faits cette semaine ?", also: "santé marche sport activité" },
    ],
  },
  {
    id: "memoire",
    title: "Ta mémoire et tes papiers",
    items: [
      { label: "De quoi avons-nous parlé la dernière fois ?", also: "conversation souvenir historique" },
      { label: "Que sais-tu de moi ?", also: "souvenirs profil faits" },
      { label: "Retiens que", open: true, also: "souviens mémoriser apprendre" },
      { label: "Prends en note :", open: true, also: "écrire noter idée" },
      { label: "Cherche dans mes documents :", open: true, also: "pdf word excel fichier" },
      { label: "Résume mon dernier document", also: "pdf word excel fichier" },
      { label: "Regarde ce que j'ai copié", say: "Je veux que tu lises ce que j'ai copié : affiche le bouton pour coller.", also: "presse-papiers coller texte" },
    ],
  },
  {
    id: "web",
    title: "Sur le web",
    items: [
      { label: "Cherche sur le web :", open: true, also: "internet google recherche vérifier" },
      { label: "Fais une recherche approfondie sur", open: true, also: "internet rapport dossier enquête" },
      { label: "Lis-moi cette page :", open: true, also: "adresse site lien article résumer" },
      { label: "Préviens-moi quand", open: true, also: "veille surveiller prix page internet" },
      { label: "Quelles sont les grandes nouvelles du jour ?", also: "actualités presse infos journal" },
      { label: "Qui est", open: true, also: "personne encyclopédie wikipédia" },
    ],
  },
  {
    id: "courrier",
    title: "Ton courrier",
    items: [
      { label: "Ai-je des mails importants ?", also: "gmail courrier messages reçus" },
      { label: "Cherche dans mes mails :", open: true, also: "gmail courrier" },
      { label: "Prépare un mail pour", open: true, also: "gmail écrire envoyer répondre courrier" },
    ],
  },
  {
    id: "apprendre",
    title: "Comprendre, écrire, traduire",
    items: [
      { label: "Explique-moi", open: true, also: "comprendre cours leçon" },
      { label: "Aide-moi à résoudre :", open: true, also: "exercice maths problème devoir équation" },
      { label: "Interroge-moi sur", open: true, also: "réviser quiz questions examen" },
      { label: "Trace la courbe de", open: true, also: "fonction graphique maths" },
      { label: "Rédige", open: true, also: "écrire texte lettre rapport" },
      { label: "Écris le code qui", open: true, also: "programme programmation python javascript" },
      { label: "Sois mon interprète en anglais", also: "traduction traduire langue espagnol allemand italien" },
      { label: "Traduis en anglais :", open: true, also: "traduction langue" },
      { label: "Raconte-moi une histoire vraie", also: "anecdote" },
    ],
  },
  {
    id: "aussitot",
    title: "Fait aussitôt, par l'appareil",
    items: [
      { label: "Minuteur de 10 minutes", also: "compte à rebours chrono alarme" },
      { label: "Arrête le minuteur", also: "alarme sonnerie stop" },
      { label: "Quelle heure est-il ?" },
      { label: "Quel jour sommes-nous ?", also: "date" },
      { label: "15 % de 240", also: "calcul calculer combien pourcentage addition multiplication" },
      { label: "Ouvre le mode Vision", also: "caméra regarder montrer voir objet" },
      { label: "Prends une photo", also: "caméra garder" },
      { label: "Allume la lampe torche", also: "lumière flash" },
      { label: "Mets le volume à 50 %", also: "son voix fort" },
      { label: "Combien de batterie ?", also: "charge" },
      { label: "Plein écran", also: "agrandir" },
      { label: "Efface l'écran", also: "ranger nettoyer" },
      { label: "Mode concentration", also: "tdah focus attention" },
      { label: "Passe en rubis", also: "couleur ambre émeraude améthyste rose platine glace rouge vert violet" },
      { label: "Montre ton visage", also: "forme apparence orbe delta hologramme" },
      { label: "N'écoute que moi", also: "ma voix reconnaissance reconnaître" },
      { label: "Pile ou face", also: "hasard pièce" },
      { label: "Lance un dé", also: "hasard jeu" },
    ],
  },
  {
    id: "ordinateur",
    title: "Sur l'ordinateur, avec le compagnon",
    items: [
      { label: "Mets la musique en pause", also: "lecture reprendre spotify youtube vidéo son" },
      { label: "Chanson suivante", also: "musique piste morceau précédente" },
      { label: "Volume de l'ordinateur à 40 %", also: "son monter baisser" },
      { label: "Coupe le son de l'ordinateur", also: "muet silence rétablir" },
      { label: "Luminosité à 60 %", also: "écran monter baisser" },
      { label: "Ouvre YouTube", also: "site application lancer netflix spotify gmail" },
      { label: "Ouvre l'application", open: true, also: "lancer logiciel programme démarrer" },
      { label: "Ferme l'application", open: true, also: "quitter logiciel programme" },
      { label: "Ouvre le fichier", open: true, also: "document trouver chercher cv pdf photo" },
      { label: "Ouvre les réglages Bluetooth", also: "wifi son affichage stockage démarrage mises à jour batterie paramètres windows" },
      { label: "Comment va mon ordinateur ?", also: "état batterie disque mémoire lent place" },
      { label: "Verrouille l'ordinateur", also: "session écran bloquer" },
      { label: "Mets l'ordinateur en veille", also: "endormir" },
      { label: "Éteins l'ordinateur", also: "redémarrer arrêter" },
    ],
  },
  {
    id: "delta",
    title: "Régler Delta",
    items: [
      { label: "Prends une voix plus grave", also: "changer voix ton aigu féminine masculine" },
      { label: "Sois plus drôle", also: "caractère humour franchise concision" },
      { label: "Crée un protocole qui", open: true, also: "routine automatisation habitude matin soir phrase" },
      { label: "Visite guidée", also: "aide découvrir tour commencer tutoriel" },
      { label: "Nouveautés", path: PAGES.nouveautes, also: "nouveau changements version" },
    ],
  },
  {
    id: "pages",
    title: "Aller à",
    items: [
      { label: "Console", path: PAGES.console, also: "accueil" },
      { label: "Journée", path: PAGES.journee, also: "agenda listes rappels calendrier" },
      { label: "Santé", path: PAGES.sante, also: "sommeil pas cœur poids" },
      { label: "Mémoire", path: PAGES.memoire, also: "souvenirs conversations" },
      { label: "Documents", path: PAGES.documents, also: "pdf fichiers" },
      { label: "Notes", path: PAGES.notes },
      { label: "Protocoles", path: PAGES.protocoles, also: "routines veilles connexions raccourcis siri" },
      { label: "Journal", path: PAGES.journal, also: "historique actions" },
      { label: "Réglages", path: PAGES.reglages, also: "paramètres préférences" },
      { label: "Changer la voix de Delta", path: section("voix"), also: "réglages écouter" },
      { label: "Apprendre ma voix à Delta", path: PAGES.voix, also: "réglages reconnaître reconnaissance" },
      { label: "Couleur et forme", path: section("apparence"), also: "réglages apparence visage orbe" },
      { label: "Google Agenda, Gmail et Google Health", path: section("google"), also: "réglages relier connecter compte" },
      { label: "Telegram", path: section("telegram"), also: "réglages robot messagerie" },
      { label: "Agir sur l'ordinateur", path: PAGES.ordinateur, also: "réglages compagnon programme windows mac" },
      { label: "IA de secours", path: section("secours"), also: "réglages groq openrouter mistral openai gemma quota clé" },
      { label: "Ajouter un appareil", path: section("acces"), also: "réglages qr code téléphone ordinateur connecter accès" },
      { label: "Diagnostic", path: section("diagnostic"), also: "réglages panne problème vérifier" },
    ],
  },
];

/** 0 when a word of the query is nowhere; otherwise, the sooner the better. */
function fit(c: Command, group: string, query: string): number {
  const wanted = query.split(" ");
  const label = fold(c.label);
  const starts = (text: string, w: string) => ` ${text}`.includes(` ${w}`);
  const others = `${fold(c.also ?? "")} ${fold(group)}`;
  if (!wanted.every((w) => starts(label, w) || starts(others, w))) return 0;
  return 1 + wanted.filter((w) => starts(label, w)).length + (label.startsWith(query) ? 2 : 0);
}

/** What answers to these words, group by group. Without any word, everything. */
export function look(groups: Group[], words: string): Group[] {
  const query = fold(words);
  if (!query) return groups.filter((g) => g.items.length);
  return groups
    .map((g) => {
      const items = g.items.map((c) => ({ c, score: fit(c, g.title, query) })).filter((x) => x.score);
      items.sort((a, b) => b.score - a.score);
      return { group: { ...g, items: items.map((x) => x.c) }, best: items[0]?.score ?? 0 };
    })
    .filter((g) => g.best)
    .sort((a, b) => b.best - a.best)
    .map((g) => g.group);
}

/** The whole list, for this owner. */
export const commandsFor = ({ health, protocols, phone = false }: { health: boolean; protocols: string[]; phone?: boolean }): Group[] =>
  GROUPS.filter((g) => !phone || g.id !== "ordinateur").map((g) => {
    if (g.id === "protocoles") return { ...g, items: protocols.map((name) => ({ label: name, say: `Lance le protocole « ${name} ».`, also: "protocole routine lancer" })) };
    return health ? g : { ...g, items: g.items.filter((c) => c.path !== PAGES.sante && !/dormi|de pas/.test(c.label)) };
  });

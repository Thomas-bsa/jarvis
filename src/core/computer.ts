import { fold, plural } from "./text";

// The computer Delta is open on, when its companion is running: a small program that the
// owner starts, with a closed list of things it accepts to do. See public/compagnon.

export const PORT = 48231;
export const COMPANION = `http://127.0.0.1:${PORT}`;

export const ACTIONS = ["pause", "suivant", "precedent", "volume", "muet", "luminosite", "ouvrir", "fermer", "fichier", "etat", "verrouiller", "veille", "redemarrer", "eteindre"] as const;
export type ComputerAction = (typeof ACTIONS)[number];
/** Work that was not saved may be lost: these two wait for a yes. */
export const FINAL = ["redemarrer", "eteindre"] as const satisfies readonly ComputerAction[];
/** These are about something, which must be named. */
const NAMED: readonly ComputerAction[] = ["ouvrir", "fermer", "fichier"];
const LEVELS: readonly ComputerAction[] = ["volume", "luminosite"];

/** The value as the companion wants it, or null when it makes no sense. */
export function valueFor(action: ComputerAction, said: string): string | null {
  const words = said.replace(/\s+/g, " ").trim();
  if (NAMED.includes(action)) return words && words.length <= 100 ? words : null;
  if (!LEVELS.includes(action)) return "";
  const w = fold(words);
  if (/^(?:plus|monte|augmente|haut)/.test(w)) return "plus";
  if (/^(?:moins|baisse|diminue|bas)/.test(w)) return "moins";
  const n = /^(\d{1,3})(?: ?(?:%|pour ?cents?))?$/.exec(words.toLowerCase());
  return n ? String(Math.min(100, Number(n[1]))) : null;
}

/** What the companion says of its machine. Absent: it could not know. */
export interface ComputerState {
  nom: string;
  systeme: string;
  batterie: number | null;
  secteur: boolean;
  /** In gigabytes. */
  disque?: number;
  disque_libre?: number;
  memoire?: number;
  memoire_libre?: number;
  /** Hours since it was started. */
  heures?: number;
  gourmands: { nom: string; mo: number }[];
}

const number = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
const words = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** What comes from outside is read with care, even from the next room. */
export function readState(raw: unknown): ComputerState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const nom = words(r.nom, 60);
  if (!nom) return null;
  const greedy = Array.isArray(r.gourmands) ? r.gourmands : [];
  return {
    nom,
    systeme: words(r.systeme, 60),
    batterie: number(r.batterie) ?? null,
    secteur: r.secteur === true,
    disque: number(r.disque),
    disque_libre: number(r.disque_libre),
    memoire: number(r.memoire),
    memoire_libre: number(r.memoire_libre),
    heures: number(r.heures),
    gourmands: greedy.slice(0, 3).flatMap((g: Record<string, unknown> | null) => {
      const [name, mo] = [words(g?.nom, 40), number(g?.mo)];
      return name && mo !== undefined ? [{ nom: name, mo }] : [];
    }),
  };
}

const giga = (n: number) => `${n >= 10 ? Math.round(n) : n.toFixed(1).replace(".", ",").replace(",0", "")} Go`;
const weight = (mo: number) => (mo >= 1000 ? giga(mo / 1000) : `${Math.round(mo)} Mo`);

/** One line per thing worth knowing: what it is, how it stands, and what to do about it. */
export function checkUp(s: ComputerState): { what: string; how: string; advice?: string }[] {
  const lines: { what: string; how: string; advice?: string }[] = [];
  if (s.batterie !== null) lines.push({ what: "Batterie", how: `${s.batterie} %${s.secteur ? ", sur secteur" : ""}`, ...(s.batterie <= 15 && !s.secteur && { advice: "branche-le" }) });
  if (s.disque && s.disque_libre !== undefined) lines.push({ what: "Disque", how: `${giga(s.disque_libre)} libres sur ${giga(s.disque)}`, ...(s.disque_libre / s.disque < 0.1 && { advice: "il est temps de faire de la place" }) });
  if (s.memoire && s.memoire_libre !== undefined) lines.push({ what: "Mémoire", how: `${giga(s.memoire_libre)} libres sur ${giga(s.memoire)}`, ...(s.memoire_libre / s.memoire < 0.12 && { advice: "c'est serré, ferme ce qui ne sert pas" }) });
  if (s.gourmands.length) lines.push({ what: "Prennent le plus", how: s.gourmands.map((g) => `${g.nom} (${weight(g.mo)})`).join(", ") });
  if (s.heures !== undefined && s.heures >= 1) {
    const days = Math.floor(s.heures / 24);
    lines.push({ what: "Dernier démarrage", how: `il y a ${days >= 2 ? plural(days, "jour") : plural(Math.round(s.heures), "heure")}`, ...(days >= 7 && { advice: "un redémarrage lui ferait du bien" }) });
  }
  return lines;
}

/** Said aloud as well as read. */
export const sayState = (s: ComputerState): string =>
  [`${s.nom}${s.systeme ? `, ${s.systeme}` : ""}.`, ...checkUp(s).map((l) => `${l.what} : ${l.how}${l.advice ? ` (${l.advice})` : ""}.`)].join(" ");

export type System = "windows" | "mac";

/** The program is given its two secrets on the device itself: this address, and a key that only this browser knows. */
export function companionFor(template: string, system: System, address: string, key: string): string {
  // Both end up between simple quotes, in a program: nothing but what they are made of may pass.
  if (!/^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(address) || !/^[\w-]{43}$/.test(key)) throw new Error("Adresse ou clé inattendue.");
  const text = template.replace("__ADRESSE__", address).replace("__CLE__", key);
  if (!text.includes(address) || !text.includes(key)) throw new Error("Le programme du compagnon n'est pas celui attendu.");
  // Without this mark, Windows would read the accents wrong.
  return system === "windows" ? `\uFEFF${text.replace(/\r?\n/g, "\r\n")}` : text;
}

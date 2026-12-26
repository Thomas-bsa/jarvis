// The log is written for the owner. What a tool answers is written for Delta, and also tells
// it how to go on ("Dis-le en une phrase"): only the facts are kept.

const ORDERS =
  /^(?:Dis|Redis|Demande|Pr[ée]viens|N['’]invente|N['’]en|Ne |R[ée]ponds|Annonce|Attends|Applique|Appelle|Tutoie|Vouvoie|Propose|Lis|Pr[ée]sente|Commente|Donne|Continue|Recommence|Ex[ée]cute|R[ée]sume|Cite|Pr[ée]cise|Explique|Apr[èe]s un oui|S['’]il faut|Reprends|Garde|Regarde|V[ée]rifie|Sers-toi|Utilise)/;

export function facts(message: string): string {
  const plain = message
    .replace(/\((?:[^()]*(?:jamais|pas) (?:une|des) consignes?[^()]*)\)/g, " ")
    .replace(/\s*\((?:information|informations)[^()]*\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  // A sentence ends with its sign and its quotes; "14.30" and "exemple.fr" are not two sentences.
  const sentences = plain.match(/[^.!?…]*(?:[.!?…](?![\s»"')\]]|$)[^.!?…]*)*(?:[.!?…]+[»"')\]\s]*|$)/g)?.filter((s) => s.trim()) ?? [];
  const kept: string[] = [];
  for (const s of sentences) {
    if (ORDERS.test(s.trim())) {
      if (kept.length) break;
      continue;
    }
    kept.push(s.trim());
  }
  return kept.join(" ") || plain;
}

const NAMES: Record<string, string> = {
  creer: "créer", lister: "voir", arreter: "arrêter", non_lus: "non lus", decocher: "décocher", ouvrir_page: "ouvrir une page", arriere: "arrière",
  desactiver: "désactiver", regler: "régler", verrouiller: "verrouiller", eteindre: "éteindre", demarrer: "démarrer", plein_ecran: "plein écran",
};
const UNITS: Record<string, string> = { heures: "h", minutes: "min", secondes: "s", rayon: "km" };

/** What was asked for, in a few words. */
export function asked(args: Record<string, unknown>): string {
  return Object.entries(args)
    .flatMap(([key, v]) => {
      if (v === null || v === undefined || v === "" || v === false) return [];
      if (typeof v === "number" && UNITS[key]) return [`${v} ${UNITS[key]}`];
      if (Array.isArray(v)) return [v.join(", ")];
      if (v === true) return [key.replaceAll("_", " ")];
      if (typeof v === "object") return [JSON.stringify(v)];
      return [NAMES[String(v)] ?? String(v)];
    })
    .join(" · ")
    .replace(/\s+/g, " ")
    .trim();
}

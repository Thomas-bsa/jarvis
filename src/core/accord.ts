import { fold } from "./text";

// What leaves Delta, or cannot be undone, waits for the owner's own word. The word is
// checked here, by the code: neither the model nor a page it has read can say yes.

const KIND = /\b(?:pas de (?:soucis?|problemes?)|pourquoi pas|sans (?:souci|probleme)|je n ai rien a (?:changer|ajouter|redire))\b/g;
const DOUBT = /\b(?:non|pas|jamais|attends?|attendez|une (?:seconde|minute)|annule[rz]?|stop|arrete[rz]?|laisse tomber|plus tard|change[rz]?|modifie[rz]?|corrige[rz]?|remplace[rz]?|plutot|sauf|mais|enleve[rz]?|retire[rz]?|rajoute[rz]?|ajoute[rz]?|no|wait|don t)\b/;
const YES = /\b(?:oui|ouais|ouaip|yes|yep|ok|okay|d accord|vas y|allez y|allez|envoie[rz]?|envoies|envoyer|c est (?:bon|parfait|bien|ca|tout bon)|parfait|tres bien|nickel|impec\w*|confirme[rz]?|valide[rz]?|go|carrement|absolument|exactement|bien sur|volontiers|avec plaisir|fais le|fais ca|faites|tu peux|send it|sure)\b/;

/** "Oui, vas-y": an agreement. Doubt counts as a no. */
export function agrees(said: string | null | undefined): boolean {
  const t = fold(said ?? "").replace(KIND, " oui ");
  return Boolean(t) && !DOUBT.test(t) && YES.test(t);
}

/** Words that already are the order to take something away. */
const REMOVE = /\b(?:suppr\w+|efface\w*|oubli\w+|annul\w+|enlev\w+|retir\w+|vir\w+|vide\w*|jett?e\w*|raye\w*|debarrass\w+|nettoi\w+|nettoy\w+|coup\w+|arret\w+|delete|remove|cancel)\b/;

export const ordersRemoval = (said: string | null | undefined): boolean => REMOVE.test(fold(said ?? ""));

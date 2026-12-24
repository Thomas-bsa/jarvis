/** How the visit to Google ended, said to the owner. */
export const ENDINGS = {
  ok: "Ton compte Google est relié.",
  refus: "Tu n'as pas donné l'autorisation : rien n'a été relié.",
  expire: "Cette demande a expiré. Recommence depuis les réglages de Delta.",
  cle: "Google ne reconnaît pas l'identifiant ou le code secret. Recopie-les depuis ton projet Google.",
  souci: "Google n'a pas pu finir. Recommence dans un instant.",
} as const;

export type Ending = keyof typeof ENDINGS;
export const endingOf = (v: unknown): Ending | null => (typeof v === "string" && Object.hasOwn(ENDINGS, v) ? (v as Ending) : null);

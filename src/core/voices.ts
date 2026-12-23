import type { Voice } from "./types";

// Gemini's thirty studio voices, described for a French ear. They work with every voice
// model, so they are always offered even when the larger catalogue cannot be read.
export const VOICES: Voice[] = [
  { id: "Charon", label: "Charon", gender: "m", style: "grave et posée" },
  { id: "Algieba", label: "Algieba", gender: "m", style: "douce et veloutée" },
  { id: "Iapetus", label: "Iapetus", gender: "m", style: "claire et nette" },
  { id: "Sadaltager", label: "Sadaltager", gender: "m", style: "savante et calme" },
  { id: "Orus", label: "Orus", gender: "m", style: "ferme et assurée" },
  { id: "Achird", label: "Achird", gender: "m", style: "amicale" },
  { id: "Algenib", label: "Algenib", gender: "m", style: "rocailleuse" },
  { id: "Schedar", label: "Schedar", gender: "m", style: "égale et sobre" },
  { id: "Rasalgethi", label: "Rasalgethi", gender: "m", style: "informative" },
  { id: "Umbriel", label: "Umbriel", gender: "m", style: "détendue" },
  { id: "Zubenelgenubi", label: "Zubenelgenubi", gender: "m", style: "décontractée" },
  { id: "Enceladus", label: "Enceladus", gender: "m", style: "soufflée, intime" },
  { id: "Alnilam", label: "Alnilam", gender: "m", style: "solide" },
  { id: "Sadachbia", label: "Sadachbia", gender: "m", style: "vive" },
  { id: "Fenrir", label: "Fenrir", gender: "m", style: "enthousiaste" },
  { id: "Puck", label: "Puck", gender: "m", style: "malicieuse" },
  { id: "Sulafat", label: "Sulafat", gender: "f", style: "chaleureuse" },
  { id: "Vindemiatrix", label: "Vindemiatrix", gender: "f", style: "douce et tendre" },
  { id: "Kore", label: "Kore", gender: "f", style: "ferme et précise" },
  { id: "Gacrux", label: "Gacrux", gender: "f", style: "mûre" },
  { id: "Achernar", label: "Achernar", gender: "f", style: "feutrée" },
  { id: "Despina", label: "Despina", gender: "f", style: "fluide" },
  { id: "Aoede", label: "Aoede", gender: "f", style: "légère" },
  { id: "Callirrhoe", label: "Callirrhoe", gender: "f", style: "détendue" },
  { id: "Erinome", label: "Erinome", gender: "f", style: "limpide" },
  { id: "Autonoe", label: "Autonoe", gender: "f", style: "lumineuse" },
  { id: "Pulcherrima", label: "Pulcherrima", gender: "f", style: "directe" },
  { id: "Laomedeia", label: "Laomedeia", gender: "f", style: "entraînante" },
  { id: "Leda", label: "Leda", gender: "f", style: "jeune" },
  { id: "Zephyr", label: "Zephyr", gender: "f", style: "pétillante" },
];

export const DEFAULT_VOICE = VOICES[0];

/** The voices worth trying first when Delta is born. */
export const FIRST_CHOICES = ["Charon", "Algieba", "Iapetus", "Sulafat", "Kore", "Vindemiatrix"].map(
  (id) => VOICES.find((v) => v.id === id)!
);

export const isClassic = (id: string) => VOICES.some((v) => v.id === id);

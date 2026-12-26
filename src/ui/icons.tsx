import type { Sky } from "@/core/types";

// One hand for every icon: 24 px grid, 1.5 px line, open shapes.

const PATHS = {
  micro: "M12 3.5a2.75 2.75 0 0 1 2.75 2.75v5a2.75 2.75 0 0 1-5.5 0v-5A2.75 2.75 0 0 1 12 3.5ZM6 11a6 6 0 0 0 12 0M12 17v3.5",
  "micro-coupe": "M9.25 9.4v1.85a2.75 2.75 0 0 0 4.4 2.2M14.75 10.6V6.25a2.75 2.75 0 0 0-5.2-1.24M6 11a6 6 0 0 0 9.8 4.63M17.6 13.1A6 6 0 0 0 18 11M12 17v3.5M4 4l16 16",
  camera: "M3.75 8.5a1.5 1.5 0 0 1 1.5-1.5h2l1.4-2h6.7l1.4 2h2a1.5 1.5 0 0 1 1.5 1.5v8.75a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5ZM12 16a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5Z",
  ecran: "M4 5.25h16v10.5H4ZM9 19.25h6M12 15.75v3.5",
  photo: "M4.25 5.25h15.5v13.5H4.25ZM4.5 16l4.75-4.75 3.5 3.5 2-2 4.75 4.5M15.5 9.25h.01",
  clavier: "M3.5 7h17v10h-17ZM7 10.25h.01M10.33 10.25h.01M13.67 10.25h.01M17 10.25h.01M8.5 13.75h7",
  fermer: "m6.5 6.5 11 11M17.5 6.5l-11 11",
  envoyer: "M12 19.5v-15M6 10.25 12 4.5l6 5.75",
  journee: "M12 7.25a4.75 4.75 0 0 1 4.75 4.75h-9.5A4.75 4.75 0 0 1 12 7.25ZM3.5 16h17M7.5 19.5h9M12 4V2.75M5.6 6.6l-.9-.9M18.4 6.6l.9-.9",
  memoire: "M7 6.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM18 10a1.75 1.75 0 1 0 0-3.5A1.75 1.75 0 0 0 18 10ZM6.5 16.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM15.5 21a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM8.65 5.4l7.7 2.2M6.95 6.5l-.4 6.5M8.1 15.6l5.8 2.8M17.5 9.95l-1.6 7.6M16.6 9.3l-8.5 4.8",
  protocoles: "M4.5 6h3M4.5 12h3M4.5 18h3M11 6h8.5M11 12h8.5M11 18h5",
  reglages: "M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9M15.25 9.75a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5ZM8.75 18.75a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5Z",
  retourner: "M4.5 11a7.5 7.5 0 0 1 13-4.6L19.5 8.5M19.5 4.5v4h-4M19.5 13a7.5 7.5 0 0 1-13 4.6l-2-2.1M4.5 19.5v-4h4",
  lecture: "M8 5.5v13l10.5-6.5Z",
  pause: "M8.5 6v12M15.5 6v12",
  corbeille: "M5 7h14M9.5 7V4.5h5V7M6.75 7l.75 12.5h9L17.25 7M10.25 10.5v5.5M13.75 10.5v5.5",
  crayon: "M4.5 19.5l.75-4L15.5 5.25l3.25 3.25L8.5 18.75ZM13.25 7.5l3.25 3.25",
  plus: "M12 5v14M5 12h14",
  gauche: "m14.5 5.5-6.5 6.5 6.5 6.5",
  droite: "m9.5 5.5 6.5 6.5-6.5 6.5",
  bas: "m5.5 9.5 6.5 6.5 6.5-6.5",
  coche: "m5 12.5 4.75 4.75L19 7.5",
  cloche: "M6.5 16.5h11l-1.25-2V10.5a4.25 4.25 0 0 0-8.5 0v4ZM10.25 19.5a2 2 0 0 0 3.5 0M12 6.25V4.5",
  dehors: "M9.5 5.5H5.25v13.25H18.5V14.5M13.5 4.75h5.75v5.75M19 5l-8.5 8.5",
  telecharger: "M12 4v11M7 10.5l5 5 5-5M5 19.5h14",
  copier: "M8.75 8.75h10.5v10.5H8.75ZM15.25 5.75v-1H4.75v10.5h1",
  serie: "M5 11V9.5a2.5 2.5 0 0 1 2.5-2.5H18M15.25 4 18.5 7l-3.25 3M19 13v1.5a2.5 2.5 0 0 1-2.5 2.5H6M8.75 20 5.5 17l3.25-3",
  lieu: "M12 20.5s6.25-5.4 6.25-10.25a6.25 6.25 0 0 0-12.5 0C5.75 15.1 12 20.5 12 20.5ZM12 12.5a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5Z",
  agrandir: "M14 4.5h5.5V10M10 19.5H4.5V14M19 5l-6 6M5 19l6-6",
  message: "M4.5 5.5h15v10.75h-8l-4 3.25v-3.25h-3Z",
  prise: "M8.5 3.75v4M15.5 3.75v4M6.25 7.75h11.5v3a5.75 5.75 0 0 1-11.5 0ZM12 16.5v4",
  chercher: "M10.75 17a6.25 6.25 0 1 0 0-12.5 6.25 6.25 0 0 0 0 12.5ZM15.25 15.25l4.75 4.75",
  sortir: "M10 4.75H5.25v14.5H10M14.5 8l4 4-4 4M18.25 12H9.5",
  sante: "M3 12.75h4.25L9.5 6.5l4.25 11.5 2.5-6.75 1.25 1.5H21",
  trombone: "M16.5 8v7.75a4 4 0 0 1-8 0V6.75a2.75 2.75 0 0 1 5.5 0v8.5a1.25 1.25 0 0 1-2.5 0V8",
  document: "M6.25 3.75h7.5L18 8v12.25H6.25ZM13.5 4v4.25h4.25M9.25 12.25h5.5M9.25 15.75h5.5",
  courrier: "M3.75 6.25h16.5v11.5H3.75ZM4.25 6.75 12 13l7.75-6.25",
  monde: "M12 20.25a8.25 8.25 0 1 0 0-16.5 8.25 8.25 0 0 0 0 16.5ZM3.75 12h16.5M12 3.75c2.25 2.25 3.4 5 3.4 8.25s-1.15 6-3.4 8.25c-2.25-2.25-3.4-5-3.4-8.25s1.15-6 3.4-8.25Z",
  oeil: "M2.75 12S6.25 6 12 6s9.25 6 9.25 6-3.5 6-9.25 6-9.25-6-9.25-6ZM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  ordinateur: "M5.25 5.25h13.5v9.5H5.25ZM3 18.25h18",
  journal: "M5.5 4.25h13v15.5h-13ZM8.75 8.25h6.5M8.75 12h6.5M8.75 15.75h3.5",
  coller: "M9 5.25H6.25v14h11.5v-14H15M9 3.75h6v3H9Z",
  code: "M4.5 4.5H10V10H4.5ZM14 4.5h5.5V10H14ZM4.5 14H10v5.5H4.5ZM14 14h2.25v2.25M19.5 14v2.25M14 19.5h2.25M19.5 19.5h-.75",
  nouveau: "m11.5 3.75 1.85 5.15 5.15 1.85-5.15 1.85-1.85 5.15-1.85-5.15L4.5 10.75 9.65 8.9ZM18.25 16v4M16.25 18h4",
  avion: "M20.25 4.25 3.75 10.9l5.1 2.1 2.1 5.75 3.05-4.1 4 2.85ZM8.85 13l11.4-8.75",
  torche: "M8.75 3.75h6.5v3L14 9v9a2 2 0 0 1-4 0V9L8.75 6.75ZM8.75 6.75h6.5M12 11v2",
  fenetre: "M3.75 5.5h16.5v13H3.75ZM12.25 12.25h5.5v3.75h-5.5Z",
  partager: "M12 14.5V4M8.25 7.5 12 3.75l3.75 3.75M7.5 10.75H5.75v9.5h12.5v-9.5H16.5",
  bouclier: "M12 3.75 5.25 6.25v5c0 4 2.75 7.25 6.75 9 4-1.75 6.75-5 6.75-9v-5Z",
  visage: "M12 20.25a8.25 8.25 0 1 0 0-16.5 8.25 8.25 0 0 0 0 16.5ZM9 10h.01M15 10h.01M8.75 14.25c.8 1.15 1.9 1.75 3.25 1.75s2.45-.6 3.25-1.75",
  minuteur: "M12 20a6.75 6.75 0 1 0 0-13.5A6.75 6.75 0 0 0 12 20ZM12 10v3.25l2 1.5M9.75 3.75h4.5",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The mark of Delta. */
export function Delta({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
      <path d="M12 3.5 21 19.5H3Z" />
      <path d="M12 3.5 13.9 14.7 3 19.5M13.9 14.7 21 19.5" strokeWidth="0.9" opacity=".6" />
    </svg>
  );
}

const CLOUD = "M7.25 17.5a3.5 3.5 0 0 1-.3-7 5 5 0 0 1 9.5-1.1 4.1 4.1 0 0 1 .55 8.1Z";
const HIGH_CLOUD = "M7.25 14.5a3.5 3.5 0 0 1-.3-7 5 5 0 0 1 9.5-1.1 4.1 4.1 0 0 1 .55 8.1Z";
const SKY: Record<Sky, string> = {
  soleil: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 3v1.75M12 19.25V21M3 12h1.75M19.25 12H21M5.64 5.64l1.24 1.24M17.12 17.12l1.24 1.24M5.64 18.36l1.24-1.24M17.12 6.88l1.24-1.24",
  nuit: "M19 14.25A7.5 7.5 0 0 1 9.75 5 7.5 7.5 0 1 0 19 14.25Z",
  eclaircies: "M8.5 18.75a2.9 2.9 0 0 1-.2-5.8 4.1 4.1 0 0 1 7.85-.75 3.35 3.35 0 0 1 .45 6.55ZM5.7 11.2A3.6 3.6 0 0 1 12 7.8M8.7 2.75v1.5M3 4.9l1.05 1.05M1.75 10.25h1.5M14.4 4.9l-1.05 1.05",
  nuages: CLOUD,
  brume: "M4 8h11M18 8h2M4 12h3M10 12h10M4 16h12M19 16h1",
  pluie: `${HIGH_CLOUD}M8 17.5l-.9 2.75M12.25 17.5l-.9 2.75M16.5 17.5l-.9 2.75`,
  averses: `${HIGH_CLOUD}M9.5 17.25l-1.25 3.5M14.75 17.25l-1.25 3.5`,
  neige: `${HIGH_CLOUD}M8 18.25h.01M12 18.25h.01M16 18.25h.01M10 20.75h.01M14 20.75h.01`,
  orage: `${HIGH_CLOUD}M12.75 15.5l-2.5 3.25h3L11 21.75`,
};

export function SkyIcon({ sky, className = "size-5" }: { sky: Sky; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={SKY[sky]} />
    </svg>
  );
}

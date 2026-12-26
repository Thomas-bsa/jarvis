import { DEFAULT_LOOK } from "./look";
import type { City, Profile } from "./types";
import { DEFAULT_VOICE } from "./voices";

export const PARIS: City = { name: "Paris", lat: 48.8566, lon: 2.3522, tz: "Europe/Paris" };

export const DEFAULT_PROFILE: Profile = {
  born: false,
  name: "",
  callMe: "",
  tone: "tu",
  grammar: "n",
  city: PARIS,
  voice: DEFAULT_VOICE,
  traits: { humour: 45, candour: 60, brevity: 65 },
  keepTalks: true,
  learn: true,
  health: true,
  bargeIn: true,
  sounds: true,
  warnBefore: 15,
  focus: false,
  tongue: "fr",
  look: DEFAULT_LOOK,
  onlyMe: false,
};

/** Fills what a stored profile lacks, so that new settings never break an old one. */
export function completeProfile(stored: Partial<Profile> | null): Profile {
  const p = { ...DEFAULT_PROFILE };
  for (const key of Object.keys(p) as (keyof Profile)[]) {
    if (stored?.[key] !== undefined) Object.assign(p, { [key]: stored[key] });
  }
  return {
    ...p,
    city: { ...PARIS, ...stored?.city },
    voice: { ...DEFAULT_VOICE, ...stored?.voice },
    traits: { ...DEFAULT_PROFILE.traits, ...stored?.traits },
    look: { ...DEFAULT_PROFILE.look, ...stored?.look },
  };
}

import "server-only";
import { COLOURS, SHAPES, type City, type Profile, type Voice } from "@/core/types";

// What comes from a browser is checked before it is kept.

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const percent = (v: unknown, before: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : before);
const yes = (v: unknown, before: boolean) => (typeof v === "boolean" ? v : before);

function city(v: Partial<City>, before: City): City {
  const ok = text(v.name, 80) && Number.isFinite(v.lat) && Number.isFinite(v.lon) && Math.abs(v.lat!) <= 90 && Math.abs(v.lon!) <= 180;
  if (!ok) return before;
  try {
    new Intl.DateTimeFormat("fr", { timeZone: v.tz });
  } catch {
    return before;
  }
  return { name: text(v.name, 80), lat: v.lat!, lon: v.lon!, tz: v.tz! };
}

function voice(v: Partial<Voice>, before: Voice): Voice {
  const id = text(v.id, 120);
  if (!id || !/^[\w./-]+$/.test(id)) return before;
  return { id, label: text(v.label, 80) || id, gender: v.gender === "f" ? "f" : "m", style: text(v.style, 120) };
}

/** The profile after a change, every field valid. */
export function cleanProfile(change: Partial<Profile>, before: Profile): Profile {
  const has = (k: keyof Profile) => change[k] !== undefined;
  return {
    born: before.born,
    name: has("name") ? text(change.name, 60) || before.name : before.name,
    callMe: has("callMe") ? text(change.callMe, 40) : before.callMe,
    tone: change.tone === "tu" || change.tone === "vous" ? change.tone : before.tone,
    grammar: change.grammar === "m" || change.grammar === "f" || change.grammar === "n" ? change.grammar : before.grammar,
    city: change.city ? city(change.city, before.city) : before.city,
    voice: change.voice ? voice(change.voice, before.voice) : before.voice,
    traits: {
      humour: percent(change.traits?.humour, before.traits.humour),
      candour: percent(change.traits?.candour, before.traits.candour),
      brevity: percent(change.traits?.brevity, before.traits.brevity),
    },
    keepTalks: yes(change.keepTalks, before.keepTalks),
    learn: yes(change.learn, before.learn),
    health: yes(change.health, before.health),
    bargeIn: yes(change.bargeIn, before.bargeIn),
    sounds: yes(change.sounds, before.sounds),
    warnBefore: [0, 5, 10, 15, 30, 60].includes(change.warnBefore as number) ? change.warnBefore! : before.warnBefore,
    focus: yes(change.focus, before.focus),
    tongue: change.tongue === "fr" || change.tongue === "auto" ? change.tongue : before.tongue,
    look: {
      colour: COLOURS.find((c) => c === change.look?.colour) ?? before.look.colour,
      shape: SHAPES.find((x) => x === change.look?.shape) ?? before.look.shape,
    },
    onlyMe: yes(change.onlyMe, before.onlyMe),
  };
}

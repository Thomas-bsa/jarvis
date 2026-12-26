import type { Colour, Look, Shape } from "./types";

// Two colours carry meaning everywhere: the owner's (their words, their day, listening)
// and Delta's voice. The owner chooses the first; the second is always its opposite.

export type Rgb = [number, number, number];

interface Light {
  name: string;
  /** For words and lines, readable on the dark. */
  ink: string;
  /** The same, richer, for the points of light. */
  glow: Rgb;
}

export const LIGHTS: Record<Colour, Light> = {
  glace: { name: "Glace", ink: "#9cdcff", glow: [0.5, 0.8, 1] },
  ambre: { name: "Ambre", ink: "#ffc27a", glow: [1, 0.64, 0.3] },
  rubis: { name: "Rubis", ink: "#ff93a0", glow: [1, 0.36, 0.44] },
  emeraude: { name: "Émeraude", ink: "#83edb9", glow: [0.3, 0.95, 0.62] },
  amethyste: { name: "Améthyste", ink: "#cdb6ff", glow: [0.68, 0.52, 1] },
  rose: { name: "Rose", ink: "#ffb1de", glow: [1, 0.5, 0.78] },
  platine: { name: "Platine", ink: "#d7e0ea", glow: [0.84, 0.9, 1] },
};

export const SHAPE_NAMES: Record<Shape, string> = { delta: "Delta", orbe: "Orbe", visage: "Visage" };

export const DEFAULT_LOOK: Look = { colour: "glace", shape: "delta" };

/** The colour of Delta's voice: amber, or ice when the owner has taken amber. */
export const voiceOf = (colour: Colour): Colour => (colour === "ambre" ? "glace" : "ambre");

const css = ([r, g, b]: Rgb) => `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`;

/** The same two colours, for the whole page. */
export function tint(colour: Colour): string {
  const mine = LIGHTS[colour];
  const hers = LIGHTS[voiceOf(colour)];
  return `:root{--color-glace:${mine.ink};--color-ambre:${hers.ink};--halo:${css(mine.glow)};--halo-voix:${css(hers.glow)}}`;
}

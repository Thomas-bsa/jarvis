// Draws Delta's icons from one figure: `npm run icons`.
import { writeFile } from "node:fs/promises";
import sharp from "sharp";

const ICE = "#9cdcff";
const AMBER = "#ffc27a";

/** The letter Δ in space: a tetrahedron, with a light inside. `size` is the share of the icon it fills. */
function figure(size, { flat = false } = {}) {
  const at = (x, y) => `${(256 + x * 256 * size).toFixed(1)} ${(256 + y * 256 * size).toFixed(1)}`;
  const top = at(0, -0.88);
  const left = at(-1, 0.72);
  const right = at(1, 0.72);
  const heart = at(0.2, 0.2);
  const [hx, hy] = heart.split(" ");
  if (flat) {
    return `<g fill="none" stroke="#fff" stroke-linejoin="round" stroke-linecap="round">
      <path stroke-width="34" d="M${top}L${right}L${left}Z"/><path stroke-width="16" d="M${top}L${heart}L${left}M${heart}L${right}"/></g>`;
  }
  return `
    <path fill="url(#face)" d="M${top}L${heart}L${left}Z"/>
    <path fill="url(#side)" d="M${top}L${right}L${heart}Z"/>
    <g fill="none" stroke="${ICE}" stroke-linejoin="round" stroke-linecap="round">
      <path stroke-width="9" stroke-opacity=".5" d="M${top}L${heart}L${left}M${heart}L${right}"/>
      <path stroke-width="24" d="M${top}L${right}L${left}Z"/>
    </g>
    <circle cx="${hx}" cy="${hy}" r="${120 * size}" fill="url(#light)"/>
    <circle cx="${hx}" cy="${hy}" r="${17 * size + 3}" fill="#fff3e0"/>`;
}

const svg = (body, back) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="night" cx=".5" cy=".46" r=".75"><stop offset="0" stop-color="#15263a"/><stop offset=".6" stop-color="#080d15"/><stop offset="1" stop-color="#05070b"/></radialGradient>
    <linearGradient id="face" x1=".5" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="${ICE}" stop-opacity=".30"/><stop offset="1" stop-color="${ICE}" stop-opacity=".05"/></linearGradient>
    <linearGradient id="side" x1=".3" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="${ICE}" stop-opacity=".14"/><stop offset="1" stop-color="${ICE}" stop-opacity=".02"/></linearGradient>
    <radialGradient id="light"><stop offset="0" stop-color="${AMBER}" stop-opacity=".95"/><stop offset=".3" stop-color="${AMBER}" stop-opacity=".38"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></radialGradient>
  </defs>${back}${body}</svg>`;

const full = '<rect width="512" height="512" fill="url(#night)"/>';
const rounded = '<rect width="512" height="512" rx="112" fill="url(#night)"/>';
const png = (source, side) => sharp(Buffer.from(source), { density: 300 }).resize(side, side).png({ compressionLevel: 9 }).toBuffer();

const files = {
  "src/app/icon.svg": svg(figure(0.68), rounded),
  // Phones cut the corners themselves.
  "src/app/apple-icon.png": await png(svg(figure(0.62), full), 180),
  "public/icones/delta-192.png": await png(svg(figure(0.68), rounded), 192),
  "public/icones/delta-512.png": await png(svg(figure(0.68), rounded), 512),
  // Android may keep only the middle of this one.
  "public/icones/delta-plein-512.png": await png(svg(figure(0.5), full), 512),
  // The small white mark in Android's status bar.
  "public/icones/marque-96.png": await png(svg(figure(0.8, { flat: true }), ""), 96),
};
for (const [path, data] of Object.entries(files)) {
  await writeFile(new URL(`../${path}`, import.meta.url), data);
  console.log(path, data.length);
}

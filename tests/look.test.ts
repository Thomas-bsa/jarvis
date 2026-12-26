import assert from "node:assert/strict";
import { test } from "node:test";
import { LIGHTS, tint, voiceOf } from "@/core/look";
import { COLOURS, SHAPES } from "@/core/types";
import { STRIDE, bodyOf } from "@/ui/bodies";

/** How far a colour stands out from the night, as the web measures it. */
function contrast(hex: string): number {
  const light = (h: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  return (light(hex) + 0.05) / (light("#111824") + 0.05);
}

test("chaque couleur se lit sur le fond, et la voix de Delta reste différente", () => {
  for (const c of COLOURS) {
    assert.ok(contrast(LIGHTS[c].ink) >= 7, `${c} : ${contrast(LIGHTS[c].ink).toFixed(1)}`);
    assert.notEqual(voiceOf(c), c);
    assert.match(tint(c), /^:root\{--color-glace:#[0-9a-f]{6};--color-ambre:#[0-9a-f]{6};--halo:rgb\(\d+ \d+ \d+\);--halo-voix:rgb\(\d+ \d+ \d+\)\}$/);
  }
});

test("chaque forme tient dans son cadre, sans un point perdu", () => {
  for (const shape of SHAPES) {
    for (const count of [600, 3000]) {
      const data = bodyOf(shape, count);
      assert.equal(data.length, count * STRIDE);
      assert.ok(data.every(Number.isFinite), shape);
      for (let i = 0; i < count; i++) {
        const [x, y, z] = data.subarray(i * STRIDE);
        assert.ok(Math.hypot(x, y, z) < 1.45, `${shape} : ${x} ${y} ${z}`);
      }
    }
  }
});

test("un visage a une bouche et des paupières, et c'est tout ce qui bouge", () => {
  const data = bodyOf("visage", 4000);
  const parts = { jaw: 0, lids: 0, iris: 0 };
  for (let i = 0; i < 4000; i++) {
    const [jaw, drop, fade] = data.subarray(i * STRIDE + 13, i * STRIDE + 16);
    if (jaw > 0.5) parts.jaw++;
    if (drop > 0) parts.lids++;
    if (fade) parts.iris++;
  }
  assert.ok(parts.jaw > 100 && parts.lids > 80 && parts.iris > 60, JSON.stringify(parts));
  assert.ok(bodyOf("delta", 500).every((x, i) => i % STRIDE < 10 || x === 0));
});

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { GROUPS, commandsFor, look } from "@/core/commands";
import { PAGES, instant } from "@/core/instant";
import { RELEASES } from "@/core/news";

const found = (words: string, options = { health: true, protocols: ["Matin", "Je rentre"] }) => look(commandsFor(options), words).flatMap((g) => g.items.map((c) => c.label));

test("ce qui est annoncé comme immédiat l'est vraiment", () => {
  for (const c of GROUPS.find((g) => g.id === "aussitot")!.items) assert.ok(instant(c.say ?? c.label), c.label);
  assert.deepEqual(instant("Visite guidée"), { do: "visite" });
  assert.deepEqual(instant("Fais-moi la visite"), { do: "visite" });
  assert.deepEqual(instant("Quoi de neuf chez toi ?"), { do: "page", page: "nouveautes" });
  assert.equal(instant("Je prépare la visite du musée"), null);
});

test("le reste s'adresse à Delta, et non à l'appareil", () => {
  for (const g of GROUPS) {
    if (g.id === "aussitot") continue;
    for (const c of g.items) if (!c.path && !c.open && c.label !== "Visite guidée") assert.equal(instant(c.say ?? c.label), null, c.label);
  }
});

test("chaque page citée existe", () => {
  const paths = [...Object.values(PAGES), ...GROUPS.flatMap((g) => g.items.flatMap((c) => c.path ?? [])), ...RELEASES.flatMap((r) => r.items.flatMap((x) => x.path ?? []))];
  for (const p of new Set(paths)) assert.ok(existsSync(`src/app/(delta)${p.replace(/[?#].*/, "").replace(/\/$/, "")}/page.tsx`), p);
});

test("on trouve avec les mots qui viennent, même à moitié", () => {
  assert.equal(found("minu")[0], "Minuteur de 10 minutes");
  assert.ok(found("pluie").includes("Quel temps fera-t-il demain ?"));
  assert.ok(found("GMAIL").length >= 3);
  assert.equal(found("qr code")[0], "Ajouter un appareil");
  assert.equal(found("je rentre")[0], "Je rentre");
  assert.ok(found("rouge").includes("Passe en rubis"));
  assert.deepEqual(found("xyzzy"), []);
  assert.equal(look(commandsFor({ health: false, protocols: [] }), "").some((g) => g.id === "protocoles"), false);
  assert.equal(found("dormi", { health: false, protocols: [] }).length, 0);
});

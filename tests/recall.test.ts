import assert from "node:assert/strict";
import { test } from "node:test";
import { passages, retell, stems } from "@/core/recall";
import { ago } from "@/core/time";
import type { Line } from "@/core/types";

const talk = (...texts: string[]) => ({ lines: texts.map((text, i): Line => ({ who: i % 2 ? "delta" : "moi", text })) });

test("mots à chercher dans une question", () => {
  assert.deepEqual(stems("Comment s'appelle le frère de Lina ?"), ["appell", "frer", "lina"]);
  assert.deepEqual(stems("Tu te souviens de ce que je t'ai dit ?"), []);
  assert.deepEqual(stems("où est-ce que j'habitais avant ?"), stems("habité"));
  assert.deepEqual(stems("le code 4212"), ["code", "4212"]);
  assert.deepEqual(stems("ma sœur"), ["soeur"]);
});

test("retrouver un passage : la question et la réponse sont souvent dans deux phrases", () => {
  const talks = [
    talk("Quel temps fait-il ?", "Sept degrés, et de la pluie."),
    talk("J'ai un frère.", "Comment s'appelle ton frère ?", "Hugo, il vit à Brest.", "C'est noté."),
    talk("Mets du pain sur la liste.", "C'est fait."),
  ];
  const [best] = passages("Où habite Hugo, mon frère ?", talks);
  assert.equal(best.talk, 1);
  assert.ok(best.from <= 2 && best.to >= 2);
  assert.equal(passages("Que penses-tu des volcans ?", talks).length, 0);
  // The rare word decides, not the common one.
  const many = [...Array.from({ length: 6 }, (_, i) => talk(`Mon cours numéro ${i} est fini.`, "Bravo.")), talk("Mon cours de théâtre commence en mars.", "Beau projet.")];
  assert.equal(passages("le cours de théâtre", many)[0].talk, 6);
});

test("raconter une conversation dans la place donnée", () => {
  const short = talk("Mon train part à 17 h 06.", "Je te le rappellerai.");
  assert.equal(retell(short.lines, "Ada", 500), "Ada : Mon train part à 17 h 06.\nToi : Je te le rappellerai.");
  const long = talk(...Array.from({ length: 80 }, (_, i) => `Phrase numéro ${i}, avec assez de mots pour prendre de la place.`));
  const told = retell(long.lines, "Ada", 1500);
  assert.ok(told.length <= 1500, String(told.length));
  assert.match(told, /^Ada : Phrase numéro 0,/);
  assert.match(told, /\(…\)/);
  assert.match(told, /Phrase numéro 79, avec assez de mots pour prendre de la place\.$/);
  // One endless answer still leaves something.
  const huge = retell([{ who: "moi", text: "mot ".repeat(3000) }], "Ada", 300);
  assert.ok(huge.length > 100 && huge.length <= 300, String(huge.length));
});

test("quand c'était", () => {
  assert.equal(ago("2026-12-24T10:00", "2026-12-24T10:01"), "à l'instant");
  assert.equal(ago("2026-12-24T10:00", "2026-12-24T10:12"), "il y a 12 minutes");
  assert.equal(ago("2026-12-24T08:05", "2026-12-24T10:12"), "aujourd'hui à 8 h 05");
  assert.equal(ago("2026-12-23T18:00", "2026-12-24T10:12"), "hier à 18 h");
});

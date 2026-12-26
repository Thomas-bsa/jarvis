import assert from "node:assert/strict";
import { test } from "node:test";
import { bare, inPieces, tell } from "@/core/telegram";

test("un tableau, un agenda et une liste se lisent dans un message", () => {
  assert.equal(tell({ kind: "tableau", title: "Recette", markdown: "- farine" }, "2026-12-26")?.text, "**Recette**\n\n- farine");
  const agenda = tell(
    {
      kind: "agenda", title: "Demain", from: "2026-12-27", to: "2026-12-27",
      items: [{ id: "a", title: "Dentiste", start: "2026-12-27T14:00", end: "2026-12-27T14:30", allDay: false, place: "Lille", repeat: "jamais", calendar: null }],
      reminders: [{ text: "Carte vitale", at: "2026-12-27T13:30" }],
    },
    "2026-12-26"
  );
  assert.match(agenda!.text, /^\*\*.*27 décembre\*\*\n- 13 h 30 : rappel, Carte vitale\n- 14 h à 14 h 30 : Dentiste, Lille$/);
  assert.match(tell({ kind: "liste", title: "Courses", items: [{ id: "1", text: "Lait", done: true, due: null, list: "courses" }] }, "2026-12-26")!.text, /- ~~Lait~~/);
});

test("ce qui attend un oui porte ses deux boutons", () => {
  const told = tell({ kind: "accord", title: "x", held: "abc", what: "supprimer la note « Vacances »", button: "Oui, fais-le" }, "2026-12-26")!;
  assert.deepEqual(told.buttons, [{ text: "Oui, fais-le", callback_data: "oui:abc" }, { text: "Non", callback_data: "non:abc" }]);
  assert.equal(tell({ kind: "lien", title: "Appeler", label: "Appeler", url: "tel:0600000000", detail: "" }, "2026-12-26")?.buttons, undefined);
});

test("sans mise en forme, les mots restent", () => {
  assert.equal(bare("## Titre\n\n- **un** [lien](https://exemple.fr)\n- `deux`\n\n```js\nlet a = 1;\n```"), "Titre\n\n• un lien (https://exemple.fr)\n• deux\n\nlet a = 1;");
  assert.equal(bare("2 * 3 * 4 = 24, et snake_case_ici"), "2 * 3 * 4 = 24, et snake_case_ici");
});

test("un long texte est coupé entre deux paragraphes", () => {
  const pieces = inPieces(Array.from({ length: 40 }, (_, i) => `Paragraphe ${i}. ${"mot ".repeat(60)}`).join("\n\n"));
  assert.ok(pieces.length > 1 && pieces.every((p) => p.length <= 4000 && p.startsWith("Paragraphe")));
  assert.equal(inPieces("x".repeat(9000)).join("").length, 9000);
  assert.deepEqual(inPieces("  "), []);
});

test("un agenda qui n'a pas répondu n'est pas un agenda vide", () => {
  const day = { kind: "agenda" as const, title: "Demain", from: "2026-12-27", to: "2026-12-27", items: [], reminders: [] };
  assert.equal(tell(day, "2026-12-26")!.text, "**Demain**\n\nRien de prévu.");
  assert.equal(tell({ ...day, silent: ["Google Agenda"] }, "2026-12-26")!.text, "**Demain**\n\nGoogle Agenda ne répond pas pour le moment.");
  const some = tell({ ...day, reminders: [{ text: "Carte vitale", at: "2026-12-27T13:30" }], silent: ["Google Agenda", "Cours"] }, "2026-12-26")!.text;
  assert.match(some, /rappel, Carte vitale\n\nGoogle Agenda et Cours ne répondent pas pour le moment\.$/);
});

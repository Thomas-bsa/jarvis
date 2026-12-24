import assert from "node:assert/strict";
import { test } from "node:test";
import { EXHAUSTED, GONE, chooseModels, closeReason, wayAfter } from "@/core/lines";

// What Google really offered to a free key on 6 December 2026.
const OFFERED = [
  "gemini-2.5-flash-native-audio-latest",
  "gemini-2.5-flash-native-audio-preview-12-2025",
  "gemini-2.5-flash-native-audio-preview-09-2025",
  "gemini-4-live-translate",
  "gemini-4-live",
  "gemini-3.8-live-extended-thinking",
  "gemini-3.8-live",
  "gemini-3.5-transcribe-live",
  "gemini-3.5-live-translate-preview",
  "gemini-3.1-flash-live-preview",
  "gemini-robotics-er-2-streaming-preview",
];

test("choix du modèle vocal : le meilleur d'abord, les anciens en secours", () => {
  assert.deepEqual(chooseModels(OFFERED), ["gemini-4-live", "gemini-3.8-live", "gemini-3.1-flash-live-preview", "gemini-2.5-flash-native-audio-latest"]);
  assert.deepEqual(chooseModels([...OFFERED, "gemini-live-1", "gemini-live-1-duplex"]).slice(0, 3), ["gemini-live-1", "gemini-4-live", "gemini-3.8-live"]);
  assert.equal(chooseModels([...OFFERED, "gemini-live-2", "gemini-live-1"]).at(-1), "gemini-2.5-flash-native-audio-latest");
  assert.equal(chooseModels([])[0], "gemini-live-1");
});

test("refus de Google : bien compris", () => {
  assert.equal(closeReason(1011, "You exceeded your current quota, please check your plan and billing details."), EXHAUSTED);
  assert.equal(closeReason(1011, "Resource has been exhausted (e.g. check quota)."), EXHAUSTED);
  assert.equal(closeReason(1008, "models/gemini-live-1 is not found for API version v1beta, or is not supported for bidiGenerateContent."), GONE);
  // "bidiGenerateContent" contains "rate": that is not a quota.
  assert.match(closeReason(1007, "Unsupported language code 'fr-FR' for bidiGenerateContent."), /^refus : Unsupported/);
  assert.equal(closeReason(1006, ""), "ligne coupée (1006)");
});

test("après un refus : l'essai suivant", () => {
  const ways = [
    { label: "a+web", model: "a" },
    { label: "a", model: "a" },
    { label: "a-simple", model: "a" },
    { label: "b", model: "b" },
  ];
  assert.equal(wayAfter(ways, 0, EXHAUSTED), 1);
  assert.equal(wayAfter(ways, 1, EXHAUSTED), 3);
  assert.equal(wayAfter(ways, 0, GONE), 3);
  assert.equal(wayAfter(ways, 0, "refus : langue inconnue"), 1);
  assert.equal(wayAfter(ways, 3, GONE), 4);
});

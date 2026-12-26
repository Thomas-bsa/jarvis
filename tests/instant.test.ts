import assert from "node:assert/strict";
import { test } from "node:test";
import { instant, lengthIn, numberIn, sameWords } from "@/core/instant";

const yes = (said: string, wanted: Record<string, unknown>) => assert.deepEqual(instant(said), wanted, said);
const no = (said: string) => assert.equal(instant(said), null, said);

test("les nombres et les durées, en chiffres ou en lettres", () => {
  assert.equal(numberIn("vingt cinq"), 25);
  assert.equal(numberIn("quatre vingt dix"), 90);
  assert.equal(numberIn("soixante quinze"), 75);
  assert.equal(numberIn("cent"), 100);
  assert.equal(numberIn("pommes"), null);
  assert.equal(lengthIn("10 minutes"), 600);
  assert.equal(lengthIn("dix minutes"), 600);
  assert.equal(lengthIn("une heure et demie"), 5400);
  assert.equal(lengthIn("une heure trente"), 5400);
  assert.equal(lengthIn("1h30"), 5400);
  assert.equal(lengthIn("2 min 30"), 150);
  assert.equal(lengthIn("deux minutes et demie"), 150);
  assert.equal(lengthIn("un quart d heure"), 900);
  assert.equal(lengthIn("45 secondes"), 45);
  assert.equal(lengthIn("dix"), null);
  assert.equal(lengthIn("le temps de cuire"), null);
});

test("ce que l'appareil fait seul", () => {
  yes("Quelle heure est-il ?", { do: "heure" });
  yes("Delta, quel jour on est ?", { do: "date" });
  yes("Il me reste combien de batterie ?", { do: "batterie" });
  yes("Mets un minuteur de 10 minutes s'il te plaît", { do: "minuteur", seconds: 600, name: "" });
  yes("Lance un minuteur de dix minutes pour les pâtes", { do: "minuteur", seconds: 600, name: "Pâtes" });
  yes("Mets un minuteur de 12 min pour les œufs à la coque, s'il te plaît !", { do: "minuteur", seconds: 720, name: "Œufs à la coque" });
  yes("Minuteur de trois minutes pour l'infusion", { do: "minuteur", seconds: 180, name: "Infusion" });
  yes("minuteur 1h30", { do: "minuteur", seconds: 5400, name: "" });
  yes("arrête le minuteur", { do: "arreter-minuteur" });
  yes("Mets le volume à 50 %", { do: "volume", to: 50 });
  yes("volume à fond", { do: "volume", to: 100 });
  yes("Parle plus fort", { do: "volume", by: 20 });
  yes("baisse le son", { do: "volume", by: -20 });
  yes("Allume la lampe torche", { do: "torche", on: true });
  yes("éteins la torche", { do: "torche", on: false });
  yes("plein écran", { do: "plein-ecran", on: true });
  yes("quitte le plein écran", { do: "plein-ecran", on: false });
  yes("Ouvre le mode Vision", { do: "vision", on: true });
  yes("Prends une photo", { do: "photo" });
  yes("Peux-tu activer le mode concentration ?", { do: "concentration", on: true });
  yes("Passe en rouge", { do: "couleur", colour: "rubis" });
  yes("deviens un visage", { do: "forme", shape: "visage" });
  yes("Ouvre mes notes", { do: "page", page: "notes" });
  yes("va dans les réglages", { do: "page", page: "reglages" });
  yes("Efface l'écran", { do: "effacer" });
  yes("Bonne nuit", { do: "terminer" });
  yes("pile ou face", { do: "hasard", what: "piece" });
  yes("lance un dé", { do: "hasard", what: "de" });
});

test("un calcul se fait tout de suite", () => {
  const result = (said: string) => {
    const o = instant(said);
    return o?.do === "calcul" ? o.result : null;
  };
  assert.equal(result("Combien font 12 fois 7 ?"), "84");
  assert.equal(result("12 x 7"), "84");
  assert.equal(result("15 % de 240"), "36");
  assert.equal(result("racine de 144"), "12");
  assert.equal(result("calcule 3,5 + 2"), "5,5");
  assert.equal(result("8 au carré"), "64");
});

test("tout le reste est pour Delta", () => {
  no("Mets le volume du livre à la poste");
  no("Raconte-moi l'histoire du minuteur");
  no("Quelle heure est-il à Tokyo ?");
  no("Ouvre la fenêtre");
  no("Rappelle-moi d'éteindre la lampe torche");
  no("Rendez-vous le 24/12");
  no("06 12 34 56 78");
  no("2026");
  no("Passe en revue mes notes");
  no("Montre-moi un visage de Rembrandt");
  no("Que sais-tu faire avec mes photos ?");
  no("Mets du rouge sur la liste");
  no("");
});

test("la phrase d'un protocole se reconnaît malgré la politesse et la ponctuation", () => {
  assert.ok(sameWords("je rentre", "Delta, je rentre !"));
  assert.ok(sameWords("Bonne nuit", "bonne nuit Delta"));
  assert.ok(sameWords("je suis au travail", "Bon, je suis au travail."));
  assert.ok(!sameWords("je rentre", "je rentre tard ce soir"));
  assert.ok(!sameWords("", ""));
});

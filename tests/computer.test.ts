import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ACTIONS, COMPANION, PORT, checkUp, companionFor, readState, sayState, valueFor } from "@/core/computer";
import { GROUPS } from "@/core/commands";
import { PANES, instant } from "@/core/instant";
import { fold } from "@/core/text";

const programs = { windows: readFileSync("public/compagnon/windows.txt", "utf8"), mac: readFileSync("public/compagnon/mac.txt", "utf8") };
const KEY = "a".repeat(42) + "_";
/** The order given to the computer, when there is one. */
const pc = (said: string) => {
  const o = instant(said, true);
  return o?.do === "ordinateur" ? `${o.action} ${o.value}`.trim() : (o?.do ?? null);
};

test("les ordres pour l'ordinateur, dits de bien des façons", () => {
  const said: Record<string, string> = {
    "Mets la musique en pause": "pause", "Delta, coupe la musique s'il te plaît": "pause", "Remets la musique": "pause", "Pause la vidéo": "pause",
    "Chanson suivante": "suivant", "Passe à la chanson suivante": "suivant", "Change de musique": "suivant", "Morceau précédent": "precedent", "Remets la chanson précédente": "precedent",
    "Volume de l'ordinateur à 40 %": "volume 40", "Mets le son du PC à fond": "volume 100", "Monte le son de l'ordinateur": "volume plus", "Baisse un peu le son du PC": "volume moins", "Coupe le son de l'ordinateur": "muet", "Mets l'ordi en sourdine": "muet",
    "Luminosité à 60 %": "luminosite 60", "Mets la luminosité à quatre-vingts": "luminosite 80", "Baisse la luminosité": "luminosite moins", "Augmente la luminosité de l'écran": "luminosite plus",
    "Ouvre YouTube": "ouvrir YouTube", "Lance Spotify sur l'ordinateur": "ouvrir Spotify", "Ouvre l'application Visual Studio Code": "ouvrir Visual Studio Code", "Ouvre le logiciel Notepad++ sur mon PC": "ouvrir Notepad++", "Ferme Word": "fermer Word", "Quitte l'appli Photos.": "fermer Photos",
    "Ouvre les réglages Bluetooth": "ouvrir réglages bluetooth", "Montre-moi les paramètres du Wi-Fi": "ouvrir réglages wifi", "Ouvre les réglages des mises à jour": "ouvrir réglages mises à jour",
    "Ouvre le fichier Facture d'électricité": "fichier Facture d'électricité", "Ouvre mon fichier CV 2026.pdf": "fichier CV 2026.pdf",
    "Comment va mon ordinateur ?": "etat", "État du PC": "etat", "Donne-moi l'état de l'ordinateur": "etat",
    "Verrouille l'ordinateur": "verrouiller", "Verrouille mon PC": "verrouiller", "Verrouille la session": "verrouiller", "Mets l'ordinateur en veille": "veille", "Endors le PC": "veille",
  };
  for (const [words, order] of Object.entries(said)) assert.equal(pc(words), order, words);
});

test("sans compagnon, ces phrases vont à Delta ; et rien ne change pour les autres", () => {
  for (const words of ["Mets la musique en pause", "Ouvre YouTube", "Luminosité à 60 %", "Verrouille l'ordinateur"]) assert.equal(instant(words), null, words);
  // Delta's own voice, its pages and its rest keep their words.
  assert.deepEqual(instant("Mets le volume à 40", true), { do: "volume", to: 40 });
  assert.deepEqual(instant("Monte le son", true), { do: "volume", by: 20 });
  assert.deepEqual(instant("Ouvre mes documents", true), { do: "page", page: "documents" });
  assert.deepEqual(instant("Ouvre les réglages", true), { do: "page", page: "reglages" });
  assert.deepEqual(instant("Mets-toi en veille", true), { do: "terminer" });
  assert.deepEqual(instant("12 x 7", true), { do: "calcul", expression: "12 × 7", result: "84" });
});

test("ce qui n'est pas clair, ou pas sans danger, reste à Delta", () => {
  for (const words of ["Éteins l'ordinateur", "Redémarre le PC", "Arrête l'ordinateur", "Ouvre la fenêtre", "Lance la recherche", "Ouvre le document que je t'ai donné", "Quel ordinateur me conseilles-tu ?", "Mon ordinateur est lent", "Mets de la musique", "Quelle est la capitale du Pérou ?", "Ferme les yeux"])
    assert.equal(instant(words, true), null, words);
});

test("la palette dit vrai : tout part aussitôt, sauf l'arrêt", () => {
  for (const c of GROUPS.find((g) => g.id === "ordinateur")!.items) {
    const words = c.open ? `${c.label} Essai` : c.label;
    if (/Éteins/.test(words)) assert.equal(instant(words, true), null);
    else assert.equal(instant(words, true)?.do, "ordinateur", words);
  }
});

test("les valeurs", () => {
  assert.equal(valueFor("volume", "40 %"), "40");
  assert.equal(valueFor("volume", "250"), "100");
  assert.equal(valueFor("luminosite", "Augmente"), "plus");
  assert.equal(valueFor("volume", "très fort"), null);
  assert.equal(valueFor("volume", ""), null);
  assert.equal(valueFor("ouvrir", "  Bloc-notes "), "Bloc-notes");
  assert.equal(valueFor("ouvrir", " "), null);
  assert.equal(valueFor("pause", "n'importe quoi"), "");
});

test("l'état de la machine se lit, se dit, et conseille", () => {
  const s = readState({ nom: "PC-ADA", systeme: "Windows 11 Famille", memoire: 15.7, memoire_libre: 1.5, heures: 216, disque: 475.7, disque_libre: 30, batterie: 12, secteur: false, gourmands: [{ nom: "chrome", mo: 4200 }, { nom: "Teams", mo: 812 }, { nom: "" }, { nom: "de trop", mo: 1 }] })!;
  assert.equal(
    sayState(s),
    "PC-ADA, Windows 11 Famille. Batterie : 12 % (branche-le). Disque : 30 Go libres sur 476 Go (il est temps de faire de la place). Mémoire : 1,5 Go libres sur 16 Go (c'est serré, ferme ce qui ne sert pas). Prennent le plus : chrome (4,2 Go), Teams (812 Mo). Dernier démarrage : il y a 9 jours (un redémarrage lui ferait du bien)."
  );
  assert.deepEqual(checkUp(readState({ nom: "Mac" })!), []);
  for (const raw of [null, "PC", {}, { nom: 3 }, { nom: "  " }]) assert.equal(readState(raw), null);
  assert.deepEqual(readState({ nom: "x", disque: -1, memoire: "8", gourmands: [null, 3] })!.gourmands, []);
});

test("les deux programmes savent les mêmes choses, et rien d'autre", () => {
  const actions = [...ACTIONS].filter((a) => a !== "etat").sort();
  const windows = [...programs.windows.split("function Agir")[1].split("# ---------- À qui")[0].matchAll(/^ {4}'([a-z]+)' \{/gm)].map((m) => m[1]).sort();
  const mac = [...programs.mac.split("my %SAIT")[1].split("\n);")[0].matchAll(/^ {4}([a-z]+) +=> /gm)].map((m) => m[1]).sort();
  assert.deepEqual(windows, actions);
  assert.deepEqual(mac, actions);

  const places = (text: string) => Object.fromEntries([...text.matchAll(/^ +'([a-z ]+)' =>? '((?:https|ms-settings|x-apple)[^']+)'/gm)].map((m) => [m[1], m[2]]));
  const [w, m] = [places(programs.windows), places(programs.mac)];
  assert.ok(Object.keys(w).length > 20);
  assert.deepEqual(Object.keys(w).sort(), Object.keys(m).sort());
  for (const name of Object.keys(w)) if (w[name].startsWith("https")) assert.equal(w[name], m[name]);
  for (const pane of PANES) assert.ok(w[`reglages ${fold(pane)}`], pane);
  for (const text of Object.values(programs)) assert.ok(text.includes(String(PORT)));
  assert.ok(readFileSync("next.config.ts", "utf8").includes(COMPANION));
});

test("le programme reçoit son adresse et sa clé, et rien qui puisse en sortir", () => {
  for (const system of ["windows", "mac"] as const) {
    const text = companionFor(programs[system], system, "https://delta.example", KEY);
    assert.equal(text.split("https://delta.example").length, 2);
    assert.equal(text.split(KEY).length, 2);
    assert.doesNotMatch(text, /__[A-Z]+__/);
    for (const [address, key] of [["https://x.example';calc;'", KEY], ["https://x.example/", KEY], ["javascript:1", KEY], ["https://x.example", "court"], ["https://x.example", `${"a".repeat(42)}'`]]) assert.throws(() => companionFor(programs[system], system, address, key));
  }
  const windows = companionFor(programs.windows, "windows", "http://localhost:3000", KEY);
  assert.equal(windows.charCodeAt(0), 0xfeff);
  assert.doesNotMatch(windows, /[^\r]\n/);
  assert.throws(() => companionFor("autre chose", "mac", "https://delta.example", KEY));
});

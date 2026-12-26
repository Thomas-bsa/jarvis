import assert from "node:assert/strict";
import { test } from "node:test";
import { addresses, fromHtml, isAddress, letter, readBody, withoutQuotes } from "@/core/mail";
import { entities } from "@/core/text";

const b64 = (s: string, how: BufferEncoding = "utf8") => Buffer.from(s, how).toString("base64url");
const open = (raw: string) => {
  const mail = Buffer.from(raw, "base64url").toString("latin1");
  const [head, ...rest] = mail.split("\r\n\r\n");
  return { head, body: Buffer.from(rest.join("\r\n\r\n"), "base64").toString("utf8") };
};

test("un message : texte, pièces jointes et version HTML", () => {
  const m = readBody({
    mimeType: "multipart/mixed",
    parts: [
      { mimeType: "multipart/alternative", parts: [{ mimeType: "text/plain", body: { data: b64("Bonjour,\r\n\r\nÀ jeudi 14 h, au 12 rue des Lilas, comme convenu au téléphone.\r\n") } }, { mimeType: "text/html", body: { data: b64("<p>Bonjour</p>") } }] },
      { mimeType: "application/pdf", filename: "devis.pdf", body: { size: 1200 } },
    ],
  });
  assert.equal(m.text, "Bonjour,\n\nÀ jeudi 14 h, au 12 rue des Lilas, comme convenu au téléphone.");
  assert.deepEqual(m.files, ["devis.pdf"]);
});

test("un message en HTML seulement, ou dont le texte ne dit rien", () => {
  const html = "<html><head><style>p{color:red}</style></head><body><table><tr><td>Total&nbsp;:</td><td>42,50&nbsp;&euro;</td></tr></table><p>Merci&#39;s</p><ul><li>un</li><li>deux</li></ul></body></html>";
  assert.equal(readBody({ mimeType: "text/html", body: { data: b64(html) } }).text, "Total : 42,50 €\n\nMerci's\n\n- un\n- deux");
  const long = `<p>${"Votre colis arrive demain entre 9 h et 11 h. ".repeat(6)}</p>`;
  assert.match(readBody({ mimeType: "multipart/alternative", parts: [{ mimeType: "text/plain", body: { data: b64("Voir en ligne") } }, { mimeType: "text/html", body: { data: b64(long) } }] }).text, /^Votre colis arrive demain/);
  assert.equal(fromHtml("a<br>b<script>alert(1)</script>"), "a\nb");
});

test("un vieux jeu de caractères est reconnu", () => {
  const data = Buffer.from("R\xe9sum\xe9 de la r\xe9union", "latin1").toString("base64url");
  assert.equal(readBody({ mimeType: "text/plain", headers: [{ name: "Content-Type", value: 'text/plain; charset="iso-8859-1"' }], body: { data } }).text, "Résumé de la réunion");
});

test("les messages cités sont laissés de côté", () => {
  assert.equal(withoutQuotes("D'accord pour jeudi.\n\nLe lun. 3 mars 2026 à 10:12, Marie Durand <marie@exemple.fr> a écrit :\n> On se voit jeudi ?"), "D'accord pour jeudi.");
  assert.equal(withoutQuotes("Fine.\n\nOn Mon, Mar 3, 2026 at 10:12 AM Paul wrote:\n> ok?"), "Fine.");
  assert.equal(withoutQuotes("Rien de cité ici."), "Rien de cité ici.");
  assert.equal(withoutQuotes("> Tout est cité"), "> Tout est cité");
});

test("les adresses et leurs noms", () => {
  assert.deepEqual(addresses('"Durand, Marie" <marie@exemple.fr>, paul@exemple.fr'), [
    { name: "Durand, Marie", address: "marie@exemple.fr" },
    { name: "paul@exemple.fr", address: "paul@exemple.fr" },
  ]);
  assert.deepEqual(addresses("Zoé Martin <zoe.martin+delta@sous.exemple.co.uk>"), [{ name: "Zoé Martin", address: "zoe.martin+delta@sous.exemple.co.uk" }]);
  assert.deepEqual(addresses("Marie"), []);
  for (const bad of ["a@b", "a b@c.fr", "a@c.fr\r\nBcc: x@y.fr", "@c.fr", "a@-c.fr"]) assert.equal(isAddress(bad), false, bad);
});

test("un message écrit : accents, réponse, et rien qui se glisse dans l'en-tête", () => {
  const { head, body } = open(letter({ to: ["marie@exemple.fr"], subject: "Réunion de jeudi\r\nBcc: pirate@exemple.fr", text: "Bonjour Marie,\n\nÀ jeudi.", answers: { id: "<abc@mail>", references: "<x@mail>" } }));
  assert.match(head, /^To: marie@exemple\.fr\r\nSubject: =\?UTF-8\?B\?/);
  assert.doesNotMatch(head, /^Bcc:/m);
  assert.match(head, /\r\nIn-Reply-To: <abc@mail>\r\nReferences: <x@mail> <abc@mail>\r\n/);
  assert.equal(body, "Bonjour Marie,\r\n\r\nÀ jeudi.");
  const subject = [...head.matchAll(/=\?UTF-8\?B\?([^?]+)\?=/g)].map((m) => Buffer.from(m[1], "base64").toString("utf8")).join("");
  assert.equal(subject, "Réunion de jeudi Bcc: pirate@exemple.fr");
  for (const line of head.split("\r\n")) assert.ok(line.length <= 78, line);
  assert.throws(() => letter({ to: ["marie"], subject: "x", text: "y" }));
  assert.throws(() => letter({ to: ["marie@exemple.fr", "pas une adresse"], subject: "x", text: "y" }));
});

test("les signes codés d'une page, même mal formés", () => {
  assert.equal(entities("&eacute;&Ccedil;&ntilde;&euro;&nbsp;&#233;&#xE9;&inconnu;&constructor;"), "éÇñ€ éé&inconnu;&constructor;");
  assert.equal(entities("a&#99999999;b&#xD800;c&#0;"), "abc");
});

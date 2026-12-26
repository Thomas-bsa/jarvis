import assert from "node:assert/strict";
import { test } from "node:test";
import { isPublic } from "@/core/address";
import { readable } from "@/core/readable";
import { visit, webAddress } from "@/server/sources/page";

test("adresses : seul le web public est ouvert", () => {
  for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700::1111", "2a00:1450:4007:80e::200e", "::ffff:8.8.8.8"]) assert.equal(isPublic(ip), true, ip);
  for (const ip of [
    "127.0.0.1", "0.0.0.0", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.1.1", "224.0.0.1", "255.255.255.255",
    "::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:db8::1", "999.1.1.1", "bonjour", "",
  ]) assert.equal(isPublic(ip), false, ip);
});

test("adresses données par quelqu'un", () => {
  assert.equal(webAddress("lemonde.fr")?.href, "https://lemonde.fr/");
  assert.equal(webAddress(" « https://exemple.fr/a?b=c » ")?.href, "https://exemple.fr/a?b=c");
  for (const bad of ["", "bonjour", "localhost", "file:///etc/passwd", "javascript:alert(1)", "https://moi:secret@exemple.fr", "ftp://exemple.fr", "deux mots.fr"]) assert.equal(webAddress(bad), null, bad);
});

test("le voisinage du serveur reste fermé, même derrière un nom", async () => {
  await assert.rejects(visit("http://127.0.0.1:80/"), /web public/);
  await assert.rejects(visit("http://[::1]/"), /valable|web public/);
  await assert.rejects(visit("http://169.254.169.254/latest/meta-data"), /web public/);
  await assert.rejects(visit("https://exemple.fr:5432/"), /web public/);
  await assert.rejects(visit("http://0x7f.1/"), /web public/);
  await assert.rejects(visit("http://localhost.localdomain/", { timeout: 3000 }), /web public|ne répond pas/);
});

const PAGE = `<!doctype html><html><head><title>Le chat - Exemple</title>
<meta property="og:title" content="Le chat &amp; la lune"><meta property="article:published_time" content="2026-12-20T08:00:00Z">
<style>p{color:red}</style><script>var a = "<p>pas moi</p>"; if (a < 3) {}</script></head>
<body><nav><ul><li><a href="/">Accueil</a></li><li><a href="/b">Boutique</a></li></ul></nav>
<div class="cookie-banner"><p>Nous utilisons des cookies pour tout savoir de vous.</p></div>
<main><h1>Le chat &amp; la lune</h1><p>Un chat <b>noir</b> regarde la lune.<br>Elle ne dit rien.</p>
<ul><li>Il attend</li><li>Il s&#39;endort</li></ul>
<table><tr><th>Heure</th><th>Action</th></tr><tr><td>22 h</td><td>Guetter</td></tr></table>
<p>${"La nuit avance doucement sur les toits de la ville. ".repeat(12)}</p>
<aside>Nos lecteurs ont aussi aimé</aside><button>Partager</button>
<div class="related-posts"><p>À lire aussi : dix chiens célèbres</p></div></main>
<footer>Mentions légales</footer></body></html>`;

test("les mots d'une page, sans le décor", () => {
  const r = readable(PAGE);
  assert.equal(r.title, "Le chat & la lune");
  assert.equal(r.date, "2026-12-20");
  assert.match(r.text, /^## Le chat & la lune/);
  assert.match(r.text, /Un chat noir regarde la lune\./);
  assert.match(r.text, /- Il attend\n- Il s'endort/);
  assert.match(r.text, /Heure \| Action/);
  assert.match(r.text, /22 h \| Guetter/);
  for (const no of ["cookies", "Accueil", "Partager", "pas moi", "Mentions", "aussi aimé", "dix chiens", "color:red"]) assert.ok(!r.text.includes(no), no);
});

test("une page qui ne se décrit qu'aux machines, une page mal fermée", () => {
  const body = "Le texte complet de l'article. ".repeat(20);
  const r = readable(`<html><head><script type="application/ld+json">{"@graph":[{"@type":"NewsArticle","headline":"Titre","articleBody":${JSON.stringify(body)},"datePublished":"2026-01-02T10:00:00+01:00"}]}</script></head><body><div id="app"></div></body></html>`);
  assert.equal(r.title, "Titre");
  assert.equal(r.date, "2026-01-02");
  assert.ok(r.text.length > 500);
  assert.match(readable("<p>Un<p>Deux<div>Trois & quatre < cinq").text, /Un\n\nDeux\n\nTrois & quatre/);
  assert.equal(readable("").text, "");
  // A heavy page must not take seconds.
  const start = Date.now();
  readable(`<main>${"<div><p>Bonjour <a href='x'>toi</a></p>".repeat(20000)}</main>`);
  assert.ok(Date.now() - start < 1500, `${Date.now() - start} ms`);
});

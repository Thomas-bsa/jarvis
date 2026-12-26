import assert from "node:assert/strict";
import { test } from "node:test";
import { agrees, ordersRemoval } from "@/core/accord";
import { HIDDEN, hasSecret, scrub, scrubAll } from "@/core/secrets";

const hides = (text: string, secret: string) => {
  const out = scrub(text);
  assert.ok(!out.includes(secret), `« ${secret} » visible dans « ${out} »`);
  assert.ok(out.includes(HIDDEN), out);
};
const keeps = (text: string) => assert.equal(scrub(text), text);

test("secrets : ce qui se reconnaît à sa forme", () => {
  hides("ma clé sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123 fonctionne", "abcdefghijklmnop");
  hides("export GEMINI_API_KEY=AIzaSyA1234567890abcdefghijklmnopqrstuv", "AIzaSyA");
  hides("le robot 8123456789:AAF-abcdefghijklmnopqrstuvwxyz01234567", "AAF-abc");
  hides("ghp_abcdefghijklmnopqrstuvwxyz0123456789", "ghp_");
  hides("Authorization: Bearer abcdef0123456789abcdef", "abcdef0123456789");
  hides("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9P", "eyJhbGci");
  hides("-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBg\n-----END PRIVATE KEY-----", "MIIEvQ");
});

test("secrets : ce qui est annoncé", () => {
  hides("Mon mot de passe Netflix c'est Soleil42!", "Soleil42");
  hides("mon mot de passe est azerty.", "azerty");
  hides("mdp: chaton", "chaton");
  hides("Le mot de passe de mon compte Google : tartine-au-miel", "tartine");
  hides("password=hunter2hunter", "hunter2");
  hides("mon code PIN est 4821", "4821");
  hides("code pin 48 21", "48 21");
  hides("Le cryptogramme c'est 123.", "123");
  hides("Le code de ma carte est 9042", "9042");
  hides("clé wifi : 7F3A9B2C11", "7F3A9B2C11");
});

test("secrets : codes à usage unique et cartes", () => {
  hides("Votre code de vérification est 482913. Il expire dans 10 minutes.", "482913");
  hides("Utilisez le code 482 913 pour vous connecter à votre compte.", "482 913");
  hides("G-482913 est votre code de validation Google.", "482913");
  hides("482913 is your verification code", "482913");
  hides("Ma carte : 4242 4242 4242 4242, expire 04/29", "4242 4242");
  hides("4970101234567890123 ou 5555555555554444", "5555555555554444");
});

test("secrets : la vie ordinaire reste lisible", () => {
  keeps("Mon mot de passe est trop court, il faut que je le change.");
  keeps("J'ai oublié mon mot de passe.");
  keeps("Le code du portail est 4512.");
  keeps("Le code postal est 75011, à Paris.");
  keeps("Appelle le 06 12 34 56 78 demain à 14 h 30.");
  keeps("Le vol AF1234 part à 18 h 45, réservation du 12 au 15 janvier 2027.");
  keeps("La commande n° 402-1234567-7654321 arrive jeudi.");
  keeps("1 234 567 890 123 habitants, non, 67 millions.");
  keeps("Range mon passeport et retiens que mon chat s'appelle Newton.");
  assert.equal(hasSecret("Rendez-vous à 9 h 15 au 42 rue de la Paix"), false);
});

test("secrets : jusque dans les détails d'une action", () => {
  assert.deepEqual(scrubAll({ nom: "Paul", mot_de_passe: "x", liste: ["mdp : abc123", 3], n: 4 }), { nom: "Paul", mot_de_passe: HIDDEN, liste: [`mdp : ${HIDDEN}`, 3], n: 4 });
});

test("accord : seul un vrai oui compte", () => {
  for (const s of ["Oui", "oui vas-y", "Ouais, envoie !", "C'est bon", "Parfait, envoie-le", "OK", "d'accord", "Pas de souci, vas-y", "Je confirme", "Yes, send it"]) assert.equal(agrees(s), true, s);
  for (const s of ["", null, "Non", "Oui mais change l'objet", "Attends", "N'envoie pas", "Pas maintenant", "Ajoute un bonjour", "Quelle heure est-il ?", "Plutôt demain", "Ne l'envoie surtout pas"]) assert.equal(agrees(s), false, String(s));
  assert.equal(ordersRemoval("Supprime le rendez-vous de demain"), true);
  assert.equal(ordersRemoval("Annule mon dentiste"), true);
  assert.equal(ordersRemoval("Oublie ce que je t'ai dit sur Paul"), true);
  assert.equal(ordersRemoval("Lis-moi le dernier mail"), false);
});

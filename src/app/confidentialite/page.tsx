import type { Metadata } from "next";
import { Threshold } from "@/ui/threshold";

export const metadata: Metadata = {
  title: "Confidentialité",
  description: "Ce que Delta, une application personnelle, fait des données de la personne qui l'utilise.",
};

const PARTS: [string, string][] = [
  ["À qui sert cette application", "Delta est un assistant personnel, installé par une seule personne pour son propre usage. Personne d'autre ne peut s'y inscrire."],
  [
    "Ce qu'elle lit dans un compte Google",
    "Avec l'accord de cette personne, et seulement alors : les événements de Google Agenda, que Delta peut aussi créer, modifier ou supprimer à sa demande ; les messages de Gmail, que Delta lit et cherche à sa demande, avec le droit de préparer un message et de l'envoyer une fois approuvé ; et, en lecture seule, le sommeil, l'activité et les mesures de Google Health.",
  ],
  [
    "Où vont ces données",
    "Dans la base de données privée de cette personne. Elles servent à afficher sa journée et à répondre à ses questions. Pour formuler ses réponses, Delta transmet ce qui est utile à Gemini, le modèle de Google ; le partage des données de santé peut être coupé dans les réglages. Les messages de Gmail ne sont jamais copiés dans la base : ils sont lus au moment de la question.",
  ],
  ["Ce qui n'est jamais fait", "Aucune donnée n'est vendue, partagée avec d'autres personnes, ni utilisée pour la publicité."],
  [
    "Comment tout arrêter",
    "Dans Delta, Réglages, Google : débrancher le compte, ou effacer les données de santé. L'accès peut aussi être retiré depuis myaccount.google.com/permissions. Tout effacer supprime le contenu entier de la base.",
  ],
];

/** Google asks every application for such a page, even one used by a single person. */
export default function Confidentialite() {
  return (
    <Threshold>
      <h1 className="font-serif text-4xl leading-tight">Confidentialité</h1>
      <dl className="mt-6 space-y-6">
        {PARTS.map(([title, text]) => (
          <div key={title}>
            <dt className="font-medium">{title}</dt>
            <dd className="mt-1 text-brume">{text}</dd>
          </div>
        ))}
      </dl>
    </Threshold>
  );
}

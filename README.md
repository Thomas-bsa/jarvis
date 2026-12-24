# Delta

Une intelligence artificielle personnelle, dans l'esprit de JARVIS : on lui parle, elle répond avec une voix humaine, elle agit, elle se souvient et elle prend parfois les devants. Son nom est la lettre Δ, le symbole du changement.

Delta est une application web qui s'installe comme une vraie application, sur téléphone et sur ordinateur. Elle appartient à une seule personne : celle qui choisit le code d'accès à la première ouverture.

## Ce que Delta sait faire

**Parler.** Conversation en direct, sans bouton à tenir : on peut lui couper la parole, la voix s'arrête et écoute. Sous-titres à l'écran, choix parmi des dizaines de voix, réglage de l'humour, de la franchise et de la concision. Sur Chrome et Edge, son nom suffit à la réveiller (« Delta, quel temps fait-il ? »).

**Voir.** Caméra, écran partagé ou photo : « Qu'est-ce que c'est ? », « Corrige cet exercice ».

**Agir.** Agenda (Google Agenda dans les deux sens, plus tes agendas Apple ou Outlook en lecture), rappels, listes, notes, minuteurs, météo, actualités, encyclopédie, courbes et calculs, réflexion longue pour les exercices et les textes, et connexions vers la maison ou d'autres services (Home Assistant, IFTTT, Make, ntfy…).

**Se souvenir.** Chaque conversation reprend là où la précédente s'est arrêtée. Delta garde les faits durables, les notes et le texte des échanges, et va y chercher ce que tu as dit, même il y a des mois. Tout se relit, se corrige et s'efface dans la page Mémoire.

**Suivre ta santé.** Sommeil, pas, cœur, sport et poids, lus dans Google Health : une page avec les courbes, et Delta en parle quand tu le demandes. Il compare et raconte, il ne remplace pas un médecin.

**Prendre les devants.** Des protocoles lancés à la voix ou à heure fixe (« Matin », « Soir », les tiens), un message prêt à écouter au réveil, des notifications pour les rappels et avant les rendez-vous.

## Comment c'est fait

| Rôle | Service | Coût |
| --- | --- | --- |
| Hébergement | [Vercel](https://vercel.com), Next.js 16 | offre gratuite |
| Mémoire et horloge | [Supabase](https://supabase.com), Postgres | offre gratuite |
| Voix et intelligence | [Gemini](https://aistudio.google.com) (Live, texte et synthèse) | offre gratuite, avec quota |

L'appareil parle directement à Gemini avec un laissez-passer d'une heure : la vraie clé ne quitte jamais le serveur. Si le modèle vocal le plus récent est épuisé ou refusé, Delta passe au suivant, puis à un relais phrase par phrase, et enfin à la voix de l'appareil. Une coupure de réseau (tunnel, ascenseur) se répare en gardant le fil.

## Mettre Delta en ligne

1. Importer ce dépôt sur Vercel.
2. Dans le projet Vercel, onglet Storage, relier une base Supabase : son adresse s'ajoute d'elle-même aux variables.
3. Créer une clé sur [Google AI Studio](https://aistudio.google.com/apikey) et l'ajouter dans Settings, Environment Variables, sous le nom `GEMINI_API_KEY`. Redéployer.
4. **Ouvrir le site aussitôt et choisir le code d'accès** : la première personne qui le fait devient propriétaire de Delta.
5. Sur le téléphone, ajouter Delta à l'écran d'accueil, puis dans Réglages, Rappels : allumer les notifications et démarrer l'horloge.
6. Dans Réglages, Diagnostic, « Lancer l'examen » vérifie chaque organe pour de vrai.

La table nécessaire, `delta_docs`, se crée toute seule.

### Relier Google Agenda et Google Health

Google exige que chaque application ait son propre projet. Celui de Delta t'appartient, il est gratuit, et rien ne passe par un autre service. La partie Google des réglages guide pas à pas, avec les valeurs à copier et les bonnes pages à ouvrir :

1. Créer un projet sur Google Cloud.
2. Y activer Google Calendar API et Google Health API.
3. Présenter l'application : son nom, ton adresse, audience « Externe ».
4. Remplir sa carte de visite avec les trois valeurs affichées par Delta, sans logo.
5. La publier. Sans cette étape, Google retire l'autorisation tous les sept jours.
6. Créer un client « Application Web » avec l'adresse de retour affichée par Delta.
7. Donner l'identifiant et le code secret à Delta. Google ne montre le code secret qu'une fois.

Il reste à relier le compte. Google prévient que l'application n'est pas validée, ce qui est normal pour une application personnelle : « Paramètres avancés », puis « Accéder à Delta ». Pour la santé, le compte doit déjà servir dans l'application Google Health. Les comptes inscrits au programme Protection Avancée de Google ne peuvent pas relier une application personnelle.

**Si un déploiement échoue aussitôt, sans journal de compilation**, la base Supabase est sans doute en pause : l'offre gratuite s'arrête après une semaine sans activité, et Vercel refuse alors de déployer. Ouvrir le projet sur [supabase.com](https://supabase.com/dashboard), le réveiller (« Resume project »), attendre l'état « Healthy », puis redéployer. L'horloge de Delta, une fois démarrée, interroge la base assez souvent pour que cela n'arrive plus.

### Variables

| Variable | Rôle |
| --- | --- |
| `GEMINI_API_KEY` | Obligatoire. La voix et l'intelligence. |
| `POSTGRES_URL` ou `DATABASE_URL` | Obligatoire en ligne, ajoutée par Supabase. Un préfixe est accepté. |
| `DELTA_MODELE` | Facultative. Impose un modèle Gemini pour les réponses écrites. |

## Vie privée

- Tout ce que Delta sait est dans ta base Supabase. L'accès demande le code ; après huit erreurs, la porte se ferme un quart d'heure.
- Le son n'est jamais enregistré. On peut aussi désactiver la conservation du texte et l'apprentissage.
- Pour comprendre et parler, Delta envoie la voix, les textes et les images à Google. **Avec une clé gratuite, Google peut les relire et s'en servir pour améliorer ses produits.** Avec une clé payante, non. Mieux vaut ne pas confier de secrets à une clé gratuite.
- Google Agenda et Google Health ne sont lus qu'avec ton accord, et les mesures sont copiées dans ta base. Réglages, Google permet d'empêcher Delta de parler de ta santé, d'effacer ces mesures ou de débrancher le compte, ce qui rend l'autorisation à Google.
- Réglages, Données : tout télécharger, ou tout effacer.

## Développer

```bash
npm install
GEMINI_API_KEY=… npm run dev   # http://localhost:3000
npm test                       # dates, calculs, agendas, santé, mémoire, texte, choix des modèles vocaux
npm run typecheck && npm run lint
```

Sans base de données, tout va dans le fichier `.data/delta.json`.

| Dossier | Contenu |
| --- | --- |
| `src/core` | Règles pures : dates, calculs, soleil, texte, santé, voix et modèles vocaux |
| `src/server` | Base, accès, personnalité, mémoire, outils, Google, horloge, notifications |
| `src/voice` | Le moteur de conversation, côté appareil : micro, haut-parleur, lignes directe et relais |
| `src/ui` | La console, les pages et l'hologramme (WebGL) |
| `src/app` | Pages et adresses |

Pour ajouter une capacité, il suffit d'un outil de plus dans `src/server/tools` : un nom, une phrase qui dit quand s'en servir, et une fonction.

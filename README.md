# Delta

Une intelligence artificielle personnelle, dans l'esprit de JARVIS : on lui parle, elle répond avec une voix humaine, elle agit, elle se souvient et elle prend parfois les devants. Son nom est la lettre Δ, le symbole du changement.

Delta est une application web qui s'installe comme une vraie application, sur téléphone et sur ordinateur. Elle appartient à une seule personne : celle qui choisit le code d'accès à la première ouverture.

## Ce que Delta sait faire

**Parler.** Conversation en direct, sans bouton à tenir : on peut lui couper la parole, la voix s'arrête et écoute. Sous-titres à l'écran, choix parmi des dizaines de voix, réglage de l'humour, de la franchise et de la concision. Sur Chrome et Edge, son nom suffit à la réveiller (« Delta, quel temps fait-il ? »). Delta peut répondre dans la langue du moment, servir d'interprète entre deux personnes, ou avancer à petits pas quand l'esprit se disperse (mode concentration).

**Te reconnaître.** Après trois phrases lues, Delta sait qui parle et peut laisser les autres voix sans réponse. L'empreinte reste sur l'appareil.

**Voir.** Caméra, écran partagé ou photo. Le mode Vision met la caméra en plein écran : lire un texte, le traduire, reconnaître un objet, d'un bouton ou d'un signe de la main.

**Chercher.** Recherche sur le web avec les sources, lecture d'une page, dossier complet préparé en quelques minutes, et veilles : « Préviens-moi quand le prix baisse ».

**Agir.** Agenda (Google Agenda dans les deux sens, plus tes agendas Apple ou Outlook en lecture), Gmail, rappels, listes, notes, minuteurs, météo, actualités, encyclopédie, courbes et calculs, réflexion longue pour les exercices et les textes, et connexions vers la maison ou d'autres services (Home Assistant, IFTTT, Make, ntfy…).

**Lire tes documents.** PDF, Word, Excel, PowerPoint, photos : Delta les lit, les garde et les retrouve par leur contenu.

**Commander l'ordinateur.** Musique, son, luminosité, applications, fichiers, verrouillage, veille, arrêt : avec un petit programme à lancer soi-même, le compagnon.

**Obéir aussitôt.** Minuteur, calcul, volume, lampe, couleur, pages : l'appareil exécute ces ordres lui-même, sans réseau et sans consommer de demandes. « Demandes », ou Ctrl K au clavier, montre tout ce qu'on peut dire.

**Se souvenir.** Chaque conversation reprend là où la précédente s'est arrêtée. Delta garde les faits durables, les notes et le texte des échanges, et va y chercher ce que tu as dit, même il y a des mois. Tout se relit, se corrige et s'efface dans la page Mémoire.

**Suivre ta santé.** Sommeil, pas, cœur, sport et poids, lus dans Google Health : une page avec les courbes, et Delta en parle quand tu le demandes, sans remplacer un médecin.

**Prendre les devants.** Des protocoles lancés à heure fixe, par une phrase à toi (« Je rentre »), au lever du soleil, avant un rendez-vous ou depuis un raccourci ; un message prêt à écouter au réveil ; des notifications pour les rappels.

**Répondre ailleurs.** Dans Telegram, à l'écrit ou à la voix, et avec Siri ou un raccourci Android, sans ouvrir l'application.

**Demander avant d'agir.** Rien n'est envoyé, supprimé ou éteint sans ton ordre ou ton accord. Le journal garde la trace de chaque action.

## Comment c'est fait

| Rôle | Service | Coût |
| --- | --- | --- |
| Hébergement | [Vercel](https://vercel.com), Next.js 16 | offre gratuite |
| Mémoire et horloge | [Supabase](https://supabase.com), Postgres | offre gratuite |
| Voix et intelligence | [Gemini](https://aistudio.google.com) (Live, texte et synthèse) | offre gratuite, avec quota |
| En secours, si tu veux | [Groq](https://console.groq.com), [OpenRouter](https://openrouter.ai), [Mistral](https://console.mistral.ai) ou [OpenAI](https://platform.openai.com) | gratuit pour les deux premiers, avec quota |
| Messagerie, si tu veux | [Telegram](https://core.telegram.org/bots) | gratuit |

L'appareil parle directement à Gemini avec un laissez-passer d'une heure : la vraie clé ne quitte jamais le serveur. Si le modèle vocal le plus récent est épuisé ou refusé, Delta passe au suivant, puis à un relais phrase par phrase, et enfin à la voix de l'appareil. Quand Gemini n'a plus de demandes gratuites, Gemma, puis l'IA de secours choisie, répondent à sa place. Une coupure de réseau (tunnel, ascenseur) se répare en gardant le fil.

La reconnaissance de la voix, des gestes et des objets tourne sur l'appareil, avec de petits modèles téléchargés une fois.

## Mettre Delta en ligne

1. Importer ce dépôt sur Vercel.
2. Dans le projet Vercel, onglet Storage, relier une base Supabase : son adresse s'ajoute d'elle-même aux variables.
3. Créer une clé sur [Google AI Studio](https://aistudio.google.com/apikey) et l'ajouter dans Settings, Environment Variables, sous le nom `GEMINI_API_KEY`. Redéployer.
4. **Ouvrir le site aussitôt et choisir le code d'accès** : la première personne qui le fait devient propriétaire de Delta.
5. Sur le téléphone, ajouter Delta à l'écran d'accueil, puis dans Réglages, Rappels : allumer les notifications et démarrer l'horloge.
6. Dans Réglages, Diagnostic, « Lancer l'examen » vérifie chaque organe pour de vrai.

La table nécessaire, `delta_docs`, se crée toute seule.

**Si un déploiement échoue aussitôt, sans journal de compilation**, la base Supabase est sans doute en pause : l'offre gratuite s'arrête après une semaine sans activité, et Vercel refuse alors de déployer. Ouvrir le projet sur [supabase.com](https://supabase.com/dashboard), le réveiller (« Resume project »), attendre l'état « Healthy », puis redéployer. L'horloge de Delta, une fois démarrée, interroge la base assez souvent pour que cela n'arrive plus.

### Variables

| Variable | Rôle |
| --- | --- |
| `GEMINI_API_KEY` | Obligatoire. La voix et l'intelligence. |
| `POSTGRES_URL` ou `DATABASE_URL` | Obligatoire en ligne, ajoutée par Supabase. Un préfixe est accepté. |
| `DELTA_MODELE` | Facultative. Impose un modèle Gemini pour les réponses écrites. |

Les autres clés (Google, Telegram, IA de secours) se donnent dans les réglages de Delta.

## Ce qui se relie, si tu veux

### Google Agenda, Gmail et Google Health

Google exige que chaque application ait son propre projet. Celui de Delta t'appartient, il est gratuit, et rien ne passe par un autre service. La partie Google des réglages guide pas à pas, avec les valeurs à copier et les bonnes pages à ouvrir :

1. Créer un projet sur Google Cloud.
2. Y activer Google Calendar API, Gmail API et Google Health API.
3. Présenter l'application : son nom, ton adresse, audience « Externe ».
4. Remplir sa carte de visite avec les trois valeurs affichées par Delta, sans logo.
5. La publier. Sans cette étape, Google retire l'autorisation tous les sept jours.
6. Créer un client « Application Web » avec l'adresse de retour affichée par Delta.
7. Donner l'identifiant et le code secret à Delta. Google ne montre le code secret qu'une fois.

Il reste à relier le compte. Google prévient que l'application n'est pas validée, ce qui est normal pour une application personnelle : « Paramètres avancés », puis « Accéder à Delta ». Pour la santé, le compte doit déjà servir dans l'application Google Health. Les comptes inscrits au programme Protection Avancée de Google ne peuvent pas relier une application personnelle.

Un compte relié avant l'arrivée de Gmail continue sans lui. Pour l'ajouter : activer Gmail API dans le projet, puis relier le compte une nouvelle fois.

### Telegram

Le robot se crée en une minute avec [BotFather](https://t.me/BotFather). Sa clé se colle dans Réglages, Telegram, puis un lien fait le reste. Il ne répond qu'à la personne qui a ouvert ce lien.

### Siri, bouton Action, raccourcis Android

Protocoles, « Parler à Delta sans ouvrir l'application », donne une adresse secrète à placer dans un raccourci : le téléphone dicte, Delta répond. Quiconque a cette adresse peut parler à Delta ; elle se change d'un bouton.

### Le compagnon de l'ordinateur

Une page web n'a pas le droit d'agir sur la machine qui l'entoure. Le compagnon le fait pour elle : [`windows.txt`](public/compagnon/windows.txt) est du PowerShell, [`mac.txt`](public/compagnon/mac.txt) du Perl, et rien ne s'installe. Réglages, Ordinateur, le télécharge et explique comment le lancer.

- Il n'écoute que sur la machine (`127.0.0.1`), et n'obéit qu'au navigateur qui l'a téléchargé, grâce à une clé que le serveur ne connaît pas.
- Il ne connaît qu'une liste fermée d'ordres. Il ne lit pas le contenu des fichiers, ne peut ni les modifier ni les supprimer, et n'ouvre aucune adresse hors de sa liste.
- Éteindre et redémarrer demandent toujours un accord. Fermer sa fenêtre arrête tout.
- Il marche avec Chrome, Edge et Firefox. Safari empêche une page de parler à la machine.

## Vie privée

- Tout ce que Delta sait est dans ta base Supabase. L'accès demande le code ; après huit erreurs, la porte se ferme un quart d'heure.
- Le son n'est jamais enregistré. On peut aussi désactiver la conservation du texte et l'apprentissage.
- Pour comprendre et parler, Delta envoie la voix, les textes et les images à Google. **Avec une clé gratuite, Google peut les relire et s'en servir pour améliorer ses produits.** Avec une clé payante, non. Mieux vaut ne pas confier de secrets à une clé gratuite.
- Une IA de secours reçoit la même chose, les jours où elle répond. Ce que tu écris à Delta dans Telegram passe par Telegram.
- Les mots de passe, clés, codes et numéros de carte reconnus à leur forme sont masqués avant d'être gardés dans la mémoire ou envoyés par écrit à une IA. Une note garde ce que tu y écris, mais Delta n'en voit pas le secret. À voix haute, rien ne peut être masqué.
- Google Agenda, Gmail et Google Health ne sont lus qu'avec ton accord. Les mesures de santé sont copiées dans ta base, les messages jamais ; ce que Delta t'en dit fait partie de la conversation, gardée comme les autres. Réglages, Google permet d'empêcher Delta de parler de ta santé, d'effacer ces mesures ou de débrancher le compte, ce qui rend l'autorisation à Google.
- L'empreinte de ta voix, les images des gestes et la clé du compagnon ne quittent pas l'appareil.
- Réglages, Données : tout télécharger, ou tout effacer.

## Ce qu'une application web ne peut pas faire

- Écouter son nom quand elle est fermée, ou quand le téléphone est verrouillé. Siri et les raccourcis prennent le relais.
- Déplacer la souris ou toucher l'écran à ta place dans d'autres applications.
- Régler le son ou la luminosité d'un téléphone, ou y créer une alarme : Delta envoie une notification.
- Répondre sans réseau, hors des ordres que l'appareil exécute seul.

## Développer

```bash
npm install
GEMINI_API_KEY=… npm run dev   # http://localhost:3000
npm test                       # les règles pures : dates, calculs, agendas, courrier, mémoire, ordres, voix…
npm run typecheck && npm run lint
```

Sans base de données, tout va dans le fichier `.data/delta.json`.

| Dossier | Contenu |
| --- | --- |
| `src/core` | Règles pures : dates, calculs, texte, secrets, ordres immédiats, empreintes de voix, santé, modèles |
| `src/server` | Base, accès, personnalité, mémoire, outils, web, Google, Telegram, IA de secours, horloge, notifications |
| `src/voice` | Le moteur de conversation, côté appareil : micro, haut-parleur, caméra, lignes directe et relais, compagnon |
| `src/ui` | La console, les pages et l'hologramme (WebGL) |
| `src/app` | Pages et adresses |
| `public/compagnon` | Les deux programmes pour l'ordinateur |

Pour ajouter une capacité, il suffit d'un outil de plus dans `src/server/tools` : un nom, une phrase qui dit quand s'en servir, et une fonction. S'il supprime, envoie ou éteint, `asks` lui fait demander un accord.

## Merci

Plusieurs idées viennent d'[OpenUltron](https://github.com/codeWithNitish01/OpenUltron), un assistant libre pour Windows et Android. Delta n'en reprend aucun code.

La reconnaissance de la voix utilise le modèle CAM++ de [3D-Speaker](https://github.com/modelscope/3D-Speaker), celle des gestes et des objets [MediaPipe](https://ai.google.dev/edge/mediapipe), tous sous licence Apache 2.0.

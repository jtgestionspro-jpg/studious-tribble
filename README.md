# Qui l’emporte ? · pronos entre amis (V4, ex-« Le Club des Couronnes »)

Jeu de pronostics gratuit entre amis, sans dépôt, lot ni argent. Cette version réunit :
- **le Club des Couronnes V2** : ligues privées avec code d’invitation, pseudo sans compte, partage WhatsApp, salon de discussion, permissions et clôtures vérifiées par le serveur, Worker + D1, tests ;
- **le Prono Miss France 2027 (artifact)** : plateau télé bleu-blanc-rouge, défilé des 31 candidates avec leur fiche, podium à toucher, onglet Soirée et votes, Régie en direct avec télécommande ;
- **le multi-événements** : Miss France 2027 intégré, plus des événements créés par l’organisateur (cérémonies, télé-crochets, matchs, questions libres) et un classement de saison.

## Démarrer
Node.js 22.13 ou plus, sans dépendance à installer.
- `npm start` : construit puis ouvre le serveur local sur **http://127.0.0.1:8805**. Le stockage local disparaît au redémarrage.
- `npm test` : 11 tests (barèmes, API D1 à deux joueurs, événements personnalisés, migration de la bêta, Worker).
- Sur l’accueil, **Lancer l’essai** joue une soirée Miss France complète sur ton appareil avec deux amis fictifs, sans serveur.
- `CLUB_NOW=2026-12-12T21:30:00+01:00 node local.mjs` simule une autre heure (local uniquement).

## Les barèmes (au choix par événement, dans la Régie)
| Barème | Déroulé | Miss France |
|---|---|---|
| **Le prono des potes** (par défaut) | Avant le direct : 12 demi-finalistes, 1 pt chacune. Après l’annonce des 12 : 5 finalistes dans l’ordre, 2 pts par finaliste trouvée (1 si elle n’était pas dans tes 12), puis 10/5/3/2/1 pour chaque place exacte. Bonus fidélité +1 par finaliste officielle déjà dans tes 12. | 48 pts |
| **Express** | Tout avant le direct : 1 pt par demi-finaliste, 3 pts par finaliste de ton podium, 10 pts pour la gagnante. | 37 pts |
| **Escalier et 2e chance** | Barème de l’artifact : escalier sur les 12, podium d’avant-soirée, 2e chance à moitié prix, paris bonus. | 108 pts |

Pour un événement personnalisé, les mêmes barèmes s’adaptent au nombre de qualifiés et à la taille du podium. Les événements « questions » rapportent les points fixés par question.

## Structure
- `src/game.mjs` : catalogue (Miss France 2027), barèmes, validation, classement. Partagé serveur/navigateur.
- `src/core.mjs` : règles du serveur (ligues, droits, clôtures, résultats, salon), indépendantes du stockage.
- `src/api.mjs` : HTTP + stockage D1. `src/memory.mjs` : même stockage en mémoire, pour l’essai et les tests.
- `src/app.mjs`, `src/index.html`, `src/style.css` : l’interface.
- `drizzle/0000_club.sql` puis `drizzle/0001_events.sql` : la 0001 ajoute les événements, pronos et votes, et **reprend les ligues de la bêta** (Miss France 2027, barème des potes ; les pronos Top 12 et Top 5 sont conservés).
- `build.mjs` produit `dist/server/index.js` (Worker). Le serveur hébergé nécessite D1 `DB` et les deux migrations, dans l’ordre.

## Règles de confidentialité et limites
Un pseudo suffit ; le jeton de session reste sur l’appareil. Les pronos des autres restent secrets jusqu’à la clôture de l’événement, puis sont visibles dans la ligue. 50 joueurs et 12 événements par ligue ; le salon garde 200 messages, l’organisateur peut les retirer. Pas de publicité, paiement ni suivi. Le lien WhatsApp ouvre un brouillon que la personne envoie elle-même.

## Comptes et données (V3.1)

- Inscription avec prénom, nom, e-mail et mot de passe (PBKDF2-SHA-256, 100 000 itérations, sel par compte). Acceptation des conditions obligatoire, inscription aux nouvelles facultative.
- Un compte marche sur tous les appareils : chaque connexion ouvre une session (jeton Bearer, haché en base). « Me déconnecter » ferme seulement l’appareil courant.
- Dans les ligues, les autres joueurs voient « Prénom N. » ; l’e-mail n’est jamais envoyé aux autres membres.
- « Mon compte » : modifier prénom, nom et inscription aux nouvelles, télécharger ses données (JSON), supprimer son compte avec ses pronos, votes et messages.
- Export pour la personne qui gère le site : `GET /api/owner/accounts` (CSV pour Excel, ou `?format=json`) avec l’en-tête `Authorization: Bearer <OWNER_KEY>`. Définir `OWNER_KEY` (24 caractères minimum) comme secret du Worker ; sans lui, l’export est fermé.
- Les places de l’ancienne version sans compte se rattachent automatiquement au compte à la première connexion depuis le même appareil.
- Migration : `drizzle/0002_accounts.sql` (tables accounts et sessions, colonne members.account).

## Le catalogue du Club (événements pour toutes les ligues)

- Les personnes dont l’e-mail figure dans la variable `OWNER_EMAILS` (séparés par des virgules) gèrent le catalogue du site.
- Dans Régie, à la création d’un événement, elles choisissent « ⭐ Toutes les ligues (catalogue du Club) ». L’événement apparaît aussitôt dans toutes les ligues, avec le badge « À la une ».
- Elles règlent son chrono et saisissent ses résultats **une seule fois** pour tout le monde. Les organisateurs de ligue n’y touchent pas ; leur Régie affiche « événement du Club ».
- Miss France 2027 est publié d’office au catalogue (il ne peut pas en être retiré). Les nouvelles ligues démarrent avec le catalogue ; chaque ligue peut ajouter ses événements privés à côté.
- Les événements du catalogue restent visibles 60 jours après leur fin, puis sortent de la liste (les points restent dans la base).
- Techniquement : une pseudo-ligue `__global__` porte le catalogue (migration `drizzle/0003_catalog.sql`) ; les pronos restent rangés par ligue.

## Mise en ligne sur Netlify

Le projet contient tout le nécessaire : `netlify.toml` (site dans `dist/public`), la fonction `netlify/functions/api.mjs` (toute l’API `/api/*`) et le stockage `src/kv.mjs` sur Netlify Blobs (cohérence forte, écritures conditionnelles : pas de doublon d’e-mail ni d’écrasement entre deux appareils). Aucune base à créer.

Depuis ton ordinateur (Node.js 22.13 ou plus), dans le dossier du projet :

```
npm install
npx netlify-cli login
npx netlify-cli deploy --prod
```

À la première commande `deploy`, choisis « Create & configure a new project ». Puis, dans Netlify : Project configuration → Environment variables, ajoute :
- `OWNER_EMAILS` = ton e-mail (celui de ton compte dans l’appli) : il te donne la gestion du catalogue ;
- `OWNER_KEY` = une longue phrase secrète (24 caractères minimum) pour l’export des comptes ;
puis redéploie.

Autre voie : pousser le projet sur GitHub et le connecter à Netlify (« Import an existing project ») ; Netlify lance `node build.mjs` et déploie la fonction tout seul.

La version Cloudflare (Worker + D1) reste disponible : `dist/server/index.js` et les migrations `drizzle/`.

## Simulation de 100 parties

`npm run sim` (ou `node test/sim.mjs 100 2027 --kv` pour le stockage Netlify) joue 100 ligues complètes par l’API réelle : jusqu’à 50 joueurs, comptes dans plusieurs ligues, 3 barèmes, tours réglables, chrono décalé pendant le direct, pronos refusés après le chrono, chat (spam, messages trop longs, retraits), régie nom par nom avec annulations et révisions périmées, suppressions de compte (y compris de l’organisateur, dont le rôle passe au plus ancien membre), votes. À la fin de chaque partie, les points sont recalculés indépendamment depuis la base et comparés au classement vu par plusieurs joueurs. Résultat sur 3 graines (300 parties) : toutes terminées, aucun écart.

## Chrono du direct

L’organisateur fixe l’heure de fin des choix (environ 5 minutes avant l’annonce des qualifiés, d’après le programme) dans Régie → Chrono du direct, et peut la décaler pendant l’émission (−5, +5, +15 min, Fermer maintenant). Les joueurs voient un compte à rebours à la seconde dans Mon prono pendant les 6 dernières heures.

## Tours réglables

Dans Régie, « Régler les tours » fixe le nombre gardé au 1er tour (12 par défaut pour Miss France) et au 2e tour (5), classés ensuite de 1 à ce nombre. Les tours se règlent tant que la soirée n’a pas commencé. Le tableau « Les tours de la soirée » liste en direct les noms gardés au 1er tour dans l’ordre d’annonce, ceux du 2e tour, puis le classement final.

Pas encore livré : mot de passe oublié (il faut un service d’envoi d’e-mails), limite de tentatives de connexion, classement national, modération avancée, test de charge.

Les 31 candidates viennent de la [liste TF1 Pro](https://tf1pro.com/sites/default/files/pdf/2026-11/LISTE%20MISS%20FRANCE%202027.pdf). Pas d’images ni de logos officiels. Jeu indépendant, sans affiliation avec TF1 ou la Société Miss France.

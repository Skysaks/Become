# BECOME — Build who you are

[![CI](https://github.com/Skysaks/become/actions/workflows/ci.yml/badge.svg)](https://github.com/Skysaks/become/actions/workflows/ci.yml)

> **EN** — A real-life progression game for iPhone: pick a campaign, get one to three daily quests sized to your time, log what you actually did, and watch an append-only XP ledger, momentum, achievements and weekly reviews turn effort into visible proof. Offline-first, no account, French and English. Expo · React Native · TypeScript · SQLite.

**Essayer** : [skysaks.github.io/become](https://skysaks.github.io/become/) · fichier autonome : [`dist/become.html`](dist/become.html) (à télécharger et ouvrir, hors ligne, sans installation) · application iPhone : voir [Lancer l'application](#lancer-lapplication).

<p>
<img src="docs/captures/aujourdhui.png" alt="Écran Aujourd'hui : prochaine action, élan, série et niveau" width="240">
<img src="docs/captures/progres.png" alt="Écran Progrès : XP cumulée, régularité sur 7, 30 et 90 jours, XP par jour" width="240">
<img src="docs/captures/collection.png" alt="Collection d'emblèmes originaux" width="240">
</p>

> © 2026 Florian Iglesias — Tous droits réservés. Dépôt public à titre de portfolio uniquement : aucune licence n'est concédée. Voir [LICENSE](LICENSE).

## Le principe

Transformer la personne qu'on veut devenir en actions réalisables aujourd'hui, puis montrer la preuve des progrès. On choisit 1 à 3 dimensions (physique, cognitif, discipline, social, carrière, finances, émotionnel, mode de vie), un temps quotidien et une campagne de 7, 30, 66 ou 90 jours découpée en phases Fondations → Construction → Application. Chaque jour, un planificateur déterministe propose les quêtes essentielles qui tiennent dans le budget, plus des extras facultatifs et, en fin de phase, une étape clé optionnelle.

L'XP mesure l'engagement envers les objectifs choisis, jamais la valeur d'une personne. Pas de honte, pas d'urgence artificielle, pas d'XP payante : le repos planifié ne compte pas contre soi, une pause repousse la fin de campagne, et après trois jours manqués l'application propose une reprise en douceur sans toucher à l'XP cumulée.

## Ce que fait l'application

- **Accueil en moins de deux minutes** : langue, dimensions, jours de quêtes, temps quotidien, intensité, campagne suggérée, aperçu modifiable du premier jour. Une première quête utile apparaît sans aucun clic de plus.
- **Aujourd'hui** : une seule action dominante, validation en un geste, version minimale, minuteur de concentration, saisie tardive jusqu'à 7 jours, report des quêtes futures, annulation pendant 7 jours.
- **Registre d'XP en ajout seul** : une annulation ajoute un événement compensatoire, rien n'est réécrit ; chaque opération porte un identifiant, un double tap ne rapporte jamais deux fois ; plafond de 150 XP par jour d'origine.
- **Parcours** : phases, étapes clés, jours à venir, repos, pause et reprise, bibliothèque de 8 campagnes avec aperçu de 7 jours.
- **Progrès** : niveau, activité par dimension, régularité sur 7/30/90 jours (les partielles comptées à part), XP par jour avec équivalent textuel, journal des résultats mesurés (unités jamais mélangées), titre suggéré mais jamais imposé.
- **Bilan hebdomadaire** : ce qui a été fait, couverture des données, obstacles, recommandation de charge fondée sur une règle explicite, appliquée seulement si on l'accepte et seulement aux jours futurs.
- **Collection** : 12 emblèmes vectoriels originaux, gagnés par des critères prédéfinis, retirés puis rendus si une annulation les invalide ; archives des campagnes avec ce qui s'est réellement passé.
- **Profil et données** : identité future et trois objectifs, thème système/clair/sombre, français/anglais, réduction des animations, fuseau horaire (changement pour l'avenir seulement), export JSON, import atomique avec sauvegarde préalable, effacement complet.
- **Démo séparée** : trois semaines rejouées par le vrai moteur dans une base distincte, avec un bandeau permanent ; rien ne se mélange au profil réel.

| Accueil | Choix des objectifs | Détail d'une quête | Bilan hebdomadaire |
|---|---|---|---|
| <img src="docs/captures/accueil.png" alt="Accueil" width="190"> | <img src="docs/captures/objectifs.png" alt="Choix des dimensions" width="190"> | <img src="docs/captures/quete.png" alt="Détail d'une quête" width="190"> | <img src="docs/captures/bilan.png" alt="Bilan hebdomadaire" width="190"> |

## Lancer l'application

Prérequis : Node 22 LTS (≥ 22.13) ou 24 LTS, et l'application **Expo Go** (SDK 58) sur un iPhone connecté au même réseau Wi-Fi.

```bash
npm ci
npm run doctor     # versions et blocages éventuels
npm start          # puis scanner le QR code avec l'appareil photo de l'iPhone
```

```bash
npm run check      # contenu, lint, types, 78 tests unitaires et d'intégration SQLite
npm run build      # régénère dist/become.html (fichier unique hors ligne)
npm run test:e2e   # parcours de bout en bout sur dist/become.html (Playwright, téléphone et bureau)
npm run verify     # aucune ressource externe, CSP stricte, aucun secret ni donnée personnelle
npm run captures   # régénère docs/captures/
```

## Structure du dépôt

```
app/                 écrans (Expo Router) : accueil, onboarding, 5 onglets, quête, campagne, bilan, concentration, résultats, historique, clôture
src/domain/          règles pures : dates calendaires, XP, planificateur, adhérence, succès, bilan, minuteur, résultats
src/application/     cas d'usage transactionnels, seuls à écrire en base
src/data/            port de base de données, SQLite natif (expo-sqlite), SQLite WebAssembly (tests et version web), migrations
src/ui/, src/features/  thème, composants accessibles, illustrations vectorielles originales
src/i18n/            dictionnaires français et anglais (le français est typé sur les clés anglaises)
content/             catalogues éditoriaux : 48 modèles de quêtes, 8 campagnes
tests/               unitaires, intégration SQLite, parcours Playwright
scripts/             validation du contenu, build du fichier unique, vérifications, captures
dist/become.html     l'application compilée pour le navigateur, fichier unique autonome
docs/                architecture, règles produit, recette, décisions, captures, licences tierces
```

Détails : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · règles de jeu : [docs/PRODUIT.md](docs/PRODUIT.md) · résultats de recette : [docs/RECETTE.md](docs/RECETTE.md) · choix techniques : [docs/DECISIONS.md](docs/DECISIONS.md).

## Choix techniques

- **Expo SDK 58, React Native 0.88, TypeScript strict, SQLite** : une seule base de code, testable sur iPhone via Expo Go sans compte développeur.
- **Domaine pur, horloge et identifiants injectés** : toutes les règles sont testées sans appareil ; les dates locales sont calculées en jours civils, jamais en durées de 24 h (aucun jour dupliqué ou perdu au changement d'heure).
- **Une file d'accès unique à la base** : chaque écriture est une transaction sérialisée ; un échec au milieu d'une validation n'écrit rien.
- **Mêmes requêtes SQL en test et en production** : les tests d'intégration tournent sur SQLite compilé en WebAssembly.
- **Version navigateur = même code** : `dist/become.html` embarque l'application, SQLite et ses données dans un seul fichier, avec une politique de sécurité stricte et aucune requête réseau.

## Limites connues

1. **Alpha locale** : pas encore de rappels, de sauvegarde dans le cloud, d'abonnement ni de fonctions sociales ; ces écrans n'existent pas plutôt que d'afficher des boutons inertes.
2. **Validation sur iPhone physique en cours** : VoiceOver, très grandes tailles de texte, minuteur en arrière-plan et feuille de partage sont à confirmer sur appareil (voir [docs/RECETTE.md](docs/RECETTE.md)).
3. **Illustrations vectorielles** en attendant des photographies sous licence ; aucune image tierce n'est utilisée.
4. **Version navigateur** : aperçu fidèle mais sans retour haptique ni feuille de partage natives ; les données restent dans le stockage du navigateur.

## Sécurité et confidentialité

Aucun compte, aucune analytique, aucune requête réseau : tout reste sur l'appareil, dans l'espace privé de l'application. L'export est un fichier JSON lisible, non chiffré, que l'utilisateur partage lui-même. Signalement des failles : [SECURITY.md](SECURITY.md).

## Licence

© 2026 Florian Iglesias — Tous droits réservés ([LICENSE](LICENSE)). Les bibliothèques intégrées (React, React Native, Expo, sql.js, Zod…) restent sous leur licence MIT : [docs/licences/](docs/licences/). Contributions : [CONTRIBUTING.md](CONTRIBUTING.md).

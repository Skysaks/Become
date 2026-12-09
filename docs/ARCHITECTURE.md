# Architecture

BECOME est une application Expo (React Native, TypeScript strict) dont la source de vérité est une base SQLite locale. Le code est organisé en couches à dépendances descendantes uniquement.

```
app/ (écrans Expo Router)
  └─ src/ui, src/features      présentation, composants accessibles, illustrations SVG
       └─ src/application       cas d'usage transactionnels (seuls à écrire)
            ├─ src/domain       règles pures, sans React, Expo, SQLite ni horloge
            └─ src/data         port Database, adaptateurs SQLite, migrations, requêtes
```

## Domaine (`src/domain`)

| Module | Rôle |
|---|---|
| `dates.ts` | dates locales `YYYY-MM-DD` en jours civils (algorithme de Hinnant), date d'un instant dans un fuseau IANA, décalage UTC instantané |
| `xp.ts` | barème (micro 10, standard 20, exigeant 35, étape clé 60), partiel = moitié arrondie inférieure, plafond 150 XP par jour d'origine, niveaux `50·L·(L−1)` |
| `planner.ts` | planificateur déterministe : filtrage par phase, exclusions et limites de répétition, score, départage stable par hachage, budget de temps, version minimale de secours |
| `schedule.ts` | jours de repos, intervalles de pause, numéro de jour de campagne, fin projetée |
| `adherence.ts` | régularité, élan, série, jours manqués, déclenchement de la reprise |
| `achievements.ts` | registre des 12 succès, calcul des déblocages, retraits et rétablissements |
| `review.ts`, `titles.ts`, `outcomes.ts`, `focus.ts`, `quests.ts` | recommandation hebdomadaire, titres suggérés, mesures et comparaison par unité, minuteur par horodatage, transitions d'état des quêtes |
| `catalog.ts` | schémas Zod des catalogues, couverture des phases, références, contrôle éditorial |

Le lint interdit dans ce dossier les imports React/Expo/données et `Date.now()` : l'horloge (`Clock`) et les identifiants (`IdGenerator`) sont injectés.

## Application (`src/application`)

Chaque cas d'usage (`createProfile`, `completeQuest`, `undoQuest`, `skipQuest`, `rescheduleFutureQuest`, `pauseCampaign`, `submitReview`, `importProfile`…) s'exécute dans **une** transaction. Exemple de validation d'une quête :

1. identifiant d'opération déjà vu ? même contenu → résultat précédent ; contenu différent → conflit ;
2. état de la quête et fenêtre de saisie (jamais dans le futur, 7 jours en arrière au plus) ;
3. aucune réalisation active (index unique partiel en base) ;
4. plafond calculé sur le net du **jour d'origine** ;
5. ajout de la réalisation et de l'événement d'XP, mise à jour de la quête ;
6. réévaluation des succès à partir du registre ;
7. validation de la transaction, puis rafraîchissement des écrans.

Les erreurs remontent sous forme de codes typés traduits dans l'interface, jamais d'exception SQLite brute.

## Données (`src/data`)

- **Port `Database`** : `run`, `all`, `first`, `exec`, `transaction`. Toutes les opérations passent par une file FIFO : une transaction ne peut jamais être entrelacée avec une autre écriture (doubles taps, effets concurrents).
- **Natif** : `expo-sqlite` avec `withTransactionAsync` (même connexion, `PRAGMA foreign_keys` actif), WAL.
- **Tests et navigateur** : `sql.js` (SQLite en WebAssembly), même SQL, mêmes migrations ; persistance navigateur dans `localStorage`.
- **Migrations** : ajout seul, numérotées par `PRAGMA user_version`, chacune dans sa transaction, réexécution sans effet.
- **Schéma** : profils, préférences, campagnes, pauses, jours, quêtes (titres et critères conservés en français et en anglais), réalisations, événements d'XP (contraintes de signe et de compensation), sessions de concentration, mesures et observations (unité figée par observation), succès, bilans, opérations, invitations de reprise.

## Génération des journées

Au lancement, au retour au premier plan et au changement de date, `ensurePlanTx` crée les jours manquants (90 jours au plus en arrière, aujourd'hui et 2 jours d'avance), sans jamais dupliquer (`UNIQUE(campaign_id, local_date)`), puis passe en « manquées » les quêtes de plus de 7 jours. Un changement de préférences ou un bilan accepté ne replanifie que les jours futurs sans activité.

## Démo isolée

La démo vit dans un fichier SQLite distinct. Elle est produite en rejouant 21 jours via les vrais cas d'usage avec une horloge scénarisée : chaque chiffre affiché découle du même registre. Quitter la démo supprime ce fichier.

## Fichier construit `dist/become.html`

`npm run build` exporte l'application pour le web (un seul bundle, routes non fractionnées) et l'insère dans un fichier HTML unique :

- politique de sécurité : `default-src 'none'`, scripts en ligne et WebAssembly uniquement, `connect-src 'none'` ;
- navigation conservée en mémoire, pour fonctionner depuis le disque, sous un sous-chemin (GitHub Pages) ou dans un cadre isolé ;
- aucune ressource externe ; `npm run verify` et les parcours Playwright échouent si une requête réseau ou une violation de la politique apparaît.

## Ce que le dépôt vérifie

| Contrôle | Où |
|---|---|
| catalogues : schéma, identifiants uniques, phases sans trou ni chevauchement, références, formulations interdites | `scripts/validate-content.ts`, `tests/unit/catalog.test.ts` |
| règles de jeu (dates, XP, planificateur, adhérence, succès, bilan, minuteur, résultats) | `tests/unit/` |
| invariants en base : idempotence, plafond, annulation, retour arrière d'une transaction, import atomique, migration, remise à zéro | `tests/integration/` |
| complétude du français, contraste des couleurs (WCAG AA) | `tests/unit/i18n.test.ts`, `tests/unit/theme.test.ts` |
| compilation iOS (Metro + Hermes) | CI : `npm run smoke:export` |
| `dist/` correspond aux sources | CI : `npm run build:check` |
| hors ligne, sans erreur ni violation CSP, persistance, démo, sous-chemin | `tests/e2e/parcours.spec.mjs` |
| aucun secret, aucune adresse personnelle, aucun chemin machine | `scripts/verify.mjs` |

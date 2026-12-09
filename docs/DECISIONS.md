# Décisions

Chaque décision indique la date, la raison et son effet. Une évolution qui s'en écarte ajoute une entrée.

## Fondations

- **D-01 Expo, React Native, TypeScript, SQLite en local.** Une seule base de code pour iOS d'abord, testable sans compte développeur, sans serveur ni service payant pour l'alpha.
- **D-02 Planificateur déterministe et registre d'XP en ajout seul.** Testabilité, transparence, aucune dépendance à un service d'IA ; une IA éventuelle ne pourra que suggérer des modèles du catalogue, jamais attribuer d'XP.
- **D-03 Une campagne active à la fois, aucune intégration native dans l'alpha.** Moins de conflits, aucune permission demandée.
- **D-04 Direction visuelle originale.** Polices système, illustrations vectorielles dessinées dans le code (courbes topographiques, emblèmes) en attendant des photographies sous licence.
- **D-05 iOS d'abord, français et anglais, adultes, aucun écran de paiement.**

## Alpha locale — 9 décembre 2026

- **D-06 Expo SDK 58.1.2**, dernière version stable : Expo Go ne prend en charge que la dernière SDK, condition pour tester sur iPhone sans build natif.
- **D-07 Accès sérialisé à la base.** Toutes les lectures et écritures passent par une file unique ; les transactions utilisent `withTransactionAsync` (même connexion, clés étrangères actives) plutôt que `withExclusiveTransactionAsync` (nouvelle connexion sans le `PRAGMA`).
- **D-08 Tests d'intégration sur SQLite WebAssembly.** Les mêmes migrations, requêtes et cas d'usage tournent sous Node via `sql.js` ; le pilote natif reste `expo-sqlite`. Risque résiduel couvert par la recette sur iPhone.
- **D-09 Compléments au schéma.** Intervalles de pause (classer les jours rattrapés), invitations de reprise (une par semaine), plafond de budget déclaré, contrainte de valeurs non négatives par mesure, unité figée par observation, titres et critères stockés dans les deux langues, date de révélation des succès, archive JSON des campagnes.
- **D-10 Fenêtre de planification.** Aujourd'hui et 2 jours d'avance sont planifiés pour l'aperçu et le report ; un jour cible plus lointain est planifié à la demande. Un changement de préférences ne replanifie que les jours futurs sans activité.
- **D-11 Report.** Seules les quêtes futures se déplacent ; l'original sort du calcul et la copie garde la même clé d'exigence : aucun double comptage.
- **D-12 Bilan hebdomadaire.** Un par campagne et par semaine ISO de la date du bilan, sur les 7 jours terminés ; recommandations −25 % / +10 % jamais automatiques, sans hausse d'intensité physique.
- **D-13 Réalisations au-delà du plafond.** Enregistrées avec un événement à 0 XP : un événement par réalisation, audit complet ; une annulation libère la capacité du jour d'origine.
- **D-14 Démo isolée.** Fichier SQLite distinct, rempli en rejouant 21 jours via les vrais cas d'usage avec une horloge scénarisée ; bandeau permanent ; supprimée à la sortie.
- **D-15 Titres.** Correspondance dimension → titre : physique → athlète, cognitif → érudit·e, discipline et finances → stratège, social → connecteur·rice, carrière → bâtisseur·se, émotionnel et mode de vie → explorateur·rice. Suggérés, adoptés uniquement par l'utilisateur.
- **D-16 Version navigateur.** `src/data/openDatabase.web.ts` remplace `expo-sqlite` par `sql.js` (WebAssembly intégré) persisté dans `localStorage`, ce qui évite les en-têtes COOP/COEP et permet un fichier unique hors ligne.
- **D-17 Routes non fractionnées sur le web.** Un seul bundle, inséré dans `dist/become.html` ; navigation gardée en mémoire pour fonctionner depuis le disque et sous un sous-chemin.
- **D-18 Politique de sécurité stricte.** `default-src 'none'`, sans `'unsafe-eval'` : Zod est configuré sans génération de code (`jitless`) ; les parcours e2e échouent à la moindre violation.
- **D-19 Pas de rappels dans l'alpha.** Ni réglage inerte, ni demande de permission.
- **D-20 Fuseau horaire.** Un changement ne s'applique qu'aux jours futurs ; si l'environnement ne connaît pas un fuseau IANA, le fuseau de l'appareil est utilisé plutôt qu'UTC.
- **D-21 Alertes `npm audit`.** Trois alertes modérées dans `minimatch` via `@expo/fingerprint` (outillage Expo, hors de l'application). La correction proposée ramènerait Expo en SDK 52 : non appliquée, réexaminée à chaque mise à jour d'Expo. La CI bloque à partir du niveau « high ».

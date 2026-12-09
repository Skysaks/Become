# Recette

Résultats des critères d'acceptation de l'alpha locale (gates G0 et G1). Les identifiants A01–A40 apparaissent dans les noms des tests. Statuts : **validé** (test automatisé qui exécute la vraie règle ou le vrai SQL), **validé navigateur** (exercé sur `dist/become.html`, même code), **à valider sur iPhone**.

Dernière exécution : 9 décembre 2026 — `npm run check` (78 tests), `npm run test:e2e` (6 parcours), bundle iOS Hermes, `npm run build:check`, `npm run verify`.

| ID | Scénario | Statut | Preuve |
|---|---|---|---|
| A01 | Démarrage sans compte ni `.env`, hors ligne | validé navigateur · à valider sur iPhone (mode avion) | parcours e2e hors ligne, 0 requête |
| A02 | Profil réel vierge, démo séparée et signalée | validé | intégration : profil sans progrès ; démo dans une base distincte, ×7 jours de semaine |
| A03 | Accueil complet en anglais et en français | validé (textes) · validé navigateur | clés et paramètres FR/EN identiques ; parcours e2e |
| A04 | Même date ouverte 5 fois | validé | identifiants et nombre de quêtes identiques |
| A05 | Budget de 10 min | validé | essentiel ≤ 10 min ; budget de 5 min → version minimale |
| A06 | Repos, pause de 2 jours, reprise | validé | repos compté, pause non comptée, fin +2 jours |
| A07 | Changement d'heure, 29 février, changement de fuseau | validé · fuseaux sur Hermes à valider sur iPhone | Paris printemps/automne, années bissextiles, changement vers UTC+14 sans réécriture |
| A08 | Quête standard validée | validé | une réalisation active, XP et dimension créditées |
| A09 | Double tap et opération rejouée | validé | même opération concurrente → même résultat ; nouvelle opération refusée ; contenu différent → conflit |
| A10 | Quête exigeante partielle | validé | 17 XP, partielle comptée à part |
| A11 | Annuler puis revalider | validé | +n, −n, +n ; succès sans doublon |
| A12 | Six quêtes à 35 XP le même jour | validé | 35, 35, 35, 35, 10, 0 ; l'annulation libère 35 |
| A13 | Annulation après minuit | validé | compensation datée du jour d'origine |
| A14 | Seuils de niveau | validé | 0/99 → 1, 100/299 → 2, 300/599 → 3, 600 → 4 |
| A15 | Échec au milieu d'une validation | validé | injection de panne : aucune ligne écrite |
| A16 | Fermer et relancer | validé (relance simulée) · à valider sur iPhone | XP affichée = registre ; rechargement navigateur |
| A17 | Passer, expirer, reporter | validé | statuts, aucune XP, exigences conservées |
| A18 | Validation future, saisie > 7 jours | validé | refusées avec message explicite |
| A19 | 7 dues, 4 complètes, 1 partielle | validé | 4/7, partielle à part, aujourd'hui exclu |
| A20 | Aucun jour prévu | validé | « pas assez de données », ni NaN ni 100 % |
| A21 | 3 jours manqués | validé | une proposition par semaine, XP intacte, succès de reprise |
| A22 | Bilan faible refusé puis accepté | validé | rien d'automatique ; accepté → jours futurs seulement |
| A23 | Minuteur pause/reprise et arrêt du processus | validé (logique) · arrière-plan à valider sur iPhone | temps exact par horodatage, quête non validée automatiquement |
| A24 | Mesure invalide, négative, changement d'unité | validé | refus, unités jamais mélangées, édition/suppression |
| A25 | 5e quête puis annulation | validé | débloqué une fois, retiré, rétabli avec la date d'origine |
| A26 | Fin de campagne avec étape clé non faite | validé | clôture possible, archive fidèle, campagne suivante libre |
| A27 | Export puis import | validé · feuille de partage à valider sur iPhone | 14 tables identiques, sans journal d'opérations |
| A28 | Import malformé, dupliqué, trop gros, falsifié | validé | refus atomique, données intactes, sauvegarde avant remplacement |
| A29 | Mise à jour du schéma | validé | v1 → v2 sans perte, réinitialisation répétée sans effet |
| A30 | Effacement total | validé (base) · fichiers à valider sur iPhone | toutes les tables vidées, retour à l'accueil |
| A31 | Tous les onglets et boutons | validé navigateur · à valider sur iPhone | parcours e2e et passage sur chaque onglet, 0 erreur |
| A32 | Grand texte, VoiceOver, animations réduites | partiel | contrastes AA testés, rôles et libellés ; VoiceOver à valider sur iPhone |
| A33 | Petit et grand iPhone | partiel | 390 × 844 et bureau vérifiés ; iPhone SE et Pro Max à valider |
| A34 | Journée complète sans réseau | validé | aucun appel réseau dans le code ; e2e hors ligne |
| A35 | Validation du contenu | validé | schéma, références, phases, formulations interdites |
| A36 | 90 jours, 450 quêtes | validé (hors appareil) | Aujourd'hui ≈ 4 ms, Progrès ≈ 21 ms (SQLite WebAssembly) |
| A37 | Refus des rappels | sans objet | aucun rappel ni permission dans cette version |
| A38 | Changement de langue après historique | validé | titres et critères conservés dans les deux langues |
| A39 | Inspection des sources | validé | `npm run verify` : aucun secret, aucune analytique, aucune image tierce |
| A40 | Installation propre depuis le lockfile | validé | `npm ci` puis `npm run check` sur une copie vierge |

## À valider sur iPhone (Expo Go)

1. Accueil en français, une quête validée, fermeture forcée puis relance (A16).
2. Minuteur lancé, 5 minutes en arrière-plan, retour (A23).
3. VoiceOver sur Aujourd'hui et sur le détail d'une quête ; taille de texte maximale (A32).
4. Une journée en mode avion (A01, A34).
5. Export par la feuille de partage puis réimport (A27, A28).
6. iPhone SE et grand modèle (A33).

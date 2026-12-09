# Règles produit

Référence des règles appliquées par le code. Toute évolution modifie à la fois ce document, le domaine et ses tests.

## Principes

- L'XP mesure l'engagement envers des objectifs choisis ; elle ne mesure ni l'intelligence, ni la santé, ni la morale, ni la compétence.
- Pas de honte, pas d'urgence artificielle, pas d'XP achetée, pas de classement sur des attributs sensibles.
- Aucun conseil médical ou financier ; les quêtes physiques restent adaptées à ses capacités et toujours remplaçables par une version minimale.
- Le repos et les pauses font partie du plan.

## Dimensions et campagnes

Huit dimensions : physique, cognitif, discipline, social, carrière, finances, émotionnel, mode de vie. Une quête crédite une seule dimension principale.

Huit campagnes (7, 30, 66 ou 90 jours), chacune en trois phases (Fondations, Construction, Application) qui couvrent tous les jours sans trou ni chevauchement. « Le nouveau départ » (30 jours) est la campagne par défaut.

## Planificateur quotidien

Pour la phase du jour : retrait des exclusions et des modèles déjà prévus trop souvent sur 7 jours, puis score :

| Critère | Points |
|---|---|
| dimension principale de l'utilisateur | +30 |
| modèle prévu pour cette phase | +20 |
| dimension choisie | +15 |
| dimension choisie négligée (aucune réalisation complète sur les 7 derniers jours prévus) | +10 |
| déjà prévu la veille (modèle non récurrent) | −20 |
| passé au moins 2 fois sur 14 jours | −30 |

Départage stable par hachage (campagne, date, modèle) : rouvrir l'application ne change jamais le plan. Au plus 3 quêtes essentielles dans le budget de temps (un premier passage privilégie des dimensions différentes), au plus 2 extras facultatifs affichés à part. L'étape clé de fin de phase est proposée en facultatif le dernier jour de la phase. Si rien ne tient dans le budget, la version minimale de la meilleure quête est proposée.

## XP et niveaux

| Effort | Complète | Partielle |
|---|---|---|
| Micro | 10 | 5 |
| Standard | 20 | 10 |
| Exigeant | 35 | 17 |
| Étape clé | 60 | 30 |

- XP cumulée = somme des événements signés du registre (jamais négative). Niveau L atteint à `50 × L × (L − 1)` XP : 0 → 1, 100 → 2, 300 → 3, 600 → 4.
- Plafond : 150 XP positifs par **jour d'origine** de la quête (net des annulations). Une réalisation au-delà est enregistrée à 0 XP.
- Passer, reporter, mettre en pause : 0 XP. Aucune XP pour ouvrir l'application, partager ou faire un bilan.

## États d'une quête

`à faire` → `terminée` · `partielle` · `passée` · `déplacée` · `manquée`

- Saisie possible le jour même et jusqu'à 7 jours après, jamais avant.
- Annulation d'une réalisation ou d'un passage pendant 7 jours ; l'annulation ajoute un événement compensatoire daté du jour d'origine.
- Seules les quêtes futures se reportent (vers un jour prévu dans les 7 jours) ; l'original sort du calcul, la copie compte à sa nouvelle date : le nombre d'exigences est conservé.
- Version minimale choisie avant validation : compte comme complète pour son critère réduit, l'objectif initial reste visible.

## Régularité, série, reprise

- Régularité sur N jours = quêtes essentielles complètes / quêtes essentielles dues, sur les N derniers jours terminés, hors repos et pauses ; partielles comptées à part ; dénominateur nul → « pas encore assez de données ».
- Élan = régularité 7 jours en pourcentage.
- Série = jours prévus consécutifs avec au moins une quête essentielle complète ; aujourd'hui en cours ne la casse pas.
- Trois jours prévus manqués d'affilée → une proposition de reprise par semaine : version minimale du jour, réduction de charge de 25 % ou « plus tard ». L'XP cumulée n'est jamais touchée.

## Repos, pause, fin de campagne

- Les jours hors planning sont du repos : ils comptent dans la durée écoulée mais pas dans la régularité.
- Une pause exclut ses jours de la régularité et repousse d'autant la fin de campagne.
- Une campagne se clôt quand sa durée hors pauses est écoulée et que l'utilisateur ferme le bilan ; la perfection n'est jamais requise et la campagne suivante n'est jamais verrouillée.

## Bilan hebdomadaire

Un bilan par semaine (lundi–dimanche) couvrant les 7 jours terminés. Avec au moins 3 jours prévus :

- régularité < 50 % → réduire de 25 % le temps quotidien (minimum 5 min) et d'une quête essentielle si 3 ;
- régularité > 85 % et souhait de plus de défi → +10 % de temps, plafonné au budget déclaré ;
- sinon, garder le plan.

Rien ne s'applique sans accord ; une recommandation acceptée ne touche que les jours futurs. La règle et la décision sont enregistrées.

## Succès

Première quête ; 5, 25 et 100 quêtes complètes ; 5 et 30 jours actifs ; 60 et 600 minutes de concentration ; première campagne terminée ; première mesure de résultat ; première reprise après 3 jours manqués ; quêtes complètes dans 3 dimensions. Évalués à partir du registre après chaque transaction, débloqués une seule fois, retirés si une annulation les invalide, rétablis sans doublon.

## Titres

Avec au moins 5 quêtes sur 30 jours et une dimension représentant au moins 40 % de l'XP récente, un titre est suggéré (athlète, érudit·e, stratège, connecteur·rice, bâtisseur·se, explorateur·rice) ; à égalité, l'utilisateur choisit. Jamais attribué automatiquement, désactivable.

## Résultats mesurés

Mesures définies par l'utilisateur (nom, unité, sens d'amélioration, point de départ facultatif, valeurs négatives autorisées ou non). Chaque observation garde son unité ; seules les observations de même unité sont comparées.

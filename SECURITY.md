# Sécurité / Security policy

## Signaler une faille

Merci de **ne pas ouvrir d'issue publique** pour un problème de sécurité.

Signale-le en privé sur GitHub : **Security → Report a vulnerability** sur ce dépôt. Indique ce qui est
touché, comment le reproduire et l'impact attendu. Accusé de réception sous 7 jours ; merci de laisser un
délai raisonnable pour corriger avant toute divulgation.

*Please report vulnerabilities privately through GitHub's "Report a vulnerability" button, never in a
public issue.*

## Périmètre

Dans le périmètre : l'application (`app/`, `src/`), sa base SQLite locale, l'export et l'import JSON, et
`dist/become.html`.
Hors périmètre : la plateforme d'hébergement (GitHub Pages), Expo Go et les failles de dépendances déjà
suivies en amont.

## Ce qui est déjà en place

- **Aucune requête réseau**, aucun compte, aucune analytique : les données restent dans l'espace privé de
  l'application (ou dans le stockage du navigateur pour `dist/become.html`).
- **Écritures transactionnelles et idempotentes** : chaque modification passe par un cas d'usage en une
  transaction ; un échec n'écrit rien ; un identifiant d'opération rejoué ne crédite jamais deux fois.
- **Import défensif** : taille limitée à 5 Mo, format et version vérifiés, colonnes inconnues, doublons,
  références cassées et registre d'XP incohérent refusés ; tout ou rien, avec sauvegarde préalable en cas de
  remplacement.
- **Requêtes SQL paramétrées** partout ; aucune entrée utilisateur dans du SQL construit.
- **Fichier construit sous politique stricte** : `default-src 'none'`, `connect-src 'none'`, sans
  `'unsafe-eval'` ; les parcours Playwright échouent à la moindre violation ou requête réseau.
- **Aucun secret dans le code** : `npm run verify` contrôle à chaque push les clés, jetons, adresses
  personnelles et chemins machine.
- **Chaîne de dépendances contrôlée** : lockfile npm, `npm audit --audit-level=high` en CI, actions GitHub
  épinglées par empreinte SHA, jeton de CI en lecture seule.

## Limites assumées

- SQLite n'est pas chiffré par l'application : la protection repose sur le bac à sable iOS et le verrouillage
  de l'appareil.
- Le fichier d'export JSON n'est pas chiffré ; l'application le signale avant tout partage.

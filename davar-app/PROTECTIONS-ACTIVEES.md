# Protections réellement activées — DAVAR Campus

Mise à jour : 6 octobre 2026.

Ce document décrit uniquement ce qui est branché dans `davar-app/`. Les scripts
présents dans `../reference/prototype-campus/security/` ne constituent pas une
activation dans le campus Next.js.

## Socle activé

| Protection | Branchement réel | Limite assumée |
|---|---|---|
| Anti-bot | Honeypot déterministe + validation Turnstile serveur | Le honeypot ne remplace pas Turnstile ; Turnstile doit être configuré hors développement |
| Journal de défense | `security_events`, chaîne SHA-256 vérifiable | Journal best-effort si Turso est indisponible ; le refus reste fermé |
| Preuve d'appareil | WebAuthn dans `lib/server/passkeys.ts` | Ce n'est pas une empreinte physique de silicium |
| Quotas et débit | Compteurs d'opérations + rate limits par adresse/entrée | Le WAF Cloudflare doit compléter la protection au bord |
| CSRF/origine | `isSameOrigin` sur les routes modifiantes | L'en-tête Origin est obligatoire |

## Routes anti-bot

Le contrôle commun `protectSensitiveRequest` est appelé par :

- `auth.login` ;
- `auth.signup-check` et `auth.register` ;
- `auth.resend-verification` ;
- `auth.password-reset-request` et `auth.password-reset`.

Le serveur ne conserve pas la valeur du honeypot, l'e-mail ou l'IP dans le
journal de défense. Pour les événements nécessitant un sujet, seul un alias
HMAC est stocké avec `SECURITY_EVENT_PEPPER` (ou le secret de paramètres déjà
présent en repli).

## Configuration hors Git

En staging et en production, renseigner dans le gestionnaire de secrets et de
bindings, jamais dans ce dépôt :

- `TURNSTILE_SITE_KEY` — clé publique du site en local ; pour le binding
  Worker, la configuration accepte aussi `DAVAR_TURNSTILE_SITE_KEY` ;
- `TURNSTILE_SECRET_KEY` — clé privée vérifiant le jeton ;
- `TURNSTILE_ALLOWED_HOSTNAMES` — hôte(s) exact(s), séparés par des virgules
  (préfixe `DAVAR_` accepté pour la valeur de binding Worker) ;
- `SECURITY_EVENT_PEPPER` — au moins 16 caractères aléatoires.

L'application refuse les routes sensibles si `TURNSTILE_REQUIRED=true` mais que
les clés manquent. En local, `TURNSTILE_REQUIRED=false` peut être utilisé pour
les essais ; le honeypot et les autres garde-fous restent actifs.

## Vérification

- `npm test` inclut `tests/security.test.mjs` ;
- `verifySecurityChain(db)` doit retourner `valid: true` après chaque recette ;
- la migration additive est `034_securite_defense.sqlite.sql`, déclarée dans
  `scripts/staging-schema.mjs` ;
- aucune migration Turso distante n'est exécutée automatiquement par les tests.

## Ce qui n'est pas activé

Cloudflare Access pour les étudiants, Workers AI, Durable Objects, SSI, PQ,
AMTD, multi-agents, FHE, rotation automatique des secrets toutes les 24 heures
et empreinte silicium ne sont pas déclarés actifs. Ils nécessitent une décision,
un branchement et une revue de coûts séparés.

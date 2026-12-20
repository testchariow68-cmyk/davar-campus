# Protections réellement activées — DAVAR Campus

Mise à jour : 6 octobre 2026.

Ce document décrit uniquement ce qui est branché dans `davar-app/`. Les scripts
présents dans `../reference/prototype-campus/security/` ne constituent pas une
activation dans le campus Next.js.

## Socle activé

| Protection | Branchement réel | Coût / limite assumée |
|---|---|---|
| Anti-bot | Honeypot déterministe + validation Turnstile serveur sur auth et checkout | Le honeypot ne remplace pas Turnstile ; les clés doivent être configurées hors développement |
| Refus précoce | `proxy.ts` coupe les rafales avant le rendu, la base ou un fournisseur | Seau mémoire par instance, non distribué ; le WAF Cloudflare reste complémentaire |
| Quotas externes | Rate limits edge auth/paiement/IA + budgets Turso, e-mail, assistant et transcription | Aucun Durable Object, aucune écriture de compteur edge, aucun appel IA ajouté par requête |
| Journal de défense | `security_events`, chaîne SHA-256 vérifiable | Journal best-effort si Turso est indisponible ; le refus reste fermé |
| En-têtes et cache | En-têtes HTTP déterministes ; pages privées et API personnelles en `private, no-store` | Les réponses publiques gardent leurs TTL explicites |
| Anti-leech médias | Contrôle d'accès Turso puis URL R2 signée courte, `no-store` et `no-referrer` | Une URL signée peut être partagée jusqu'à son expiration ; aucun proxy de fichier coûteux |
| Preuve d'appareil | WebAuthn dans `lib/server/passkeys.ts` | Ce n'est pas une empreinte physique de silicium |
| Limite globale d'accès | Cookie d'appareil opaque + `sessions.device_hash` | **2 appareils actifs par compte** ; une troisième connexion est refusée |
| CSRF/origine | `isSameOrigin` sur les routes modifiantes | L'en-tête Origin est obligatoire |
| Staff | Rôles applicatifs `admin`/`staff`, sections et écritures séparées côté serveur | Cloudflare Access n'est pas activé ; aucune barrière Access n'est posée aux étudiants |

## Garde de bord sans service supplémentaire

`proxy.ts` conserve le refus d'une page `/campus` ou `/direction` sans cookie
`davar_session`, puis applique les seuils mémoire suivants avant la route :

- authentification : 60 requêtes par minute et par adresse ;
- checkout et retour checkout : 30 par minute et par adresse ;
- assistant et transcription : 20 par minute et par adresse ;
- espace Direction et ses API : 120 par minute et par adresse ;
- webhooks marchands : 30 par minute et par adresse, avant vérification de
  signature et accès base.

Les seuils sont réglables par `EDGE_AUTH_REQUESTS_PER_MINUTE`,
`EDGE_PAYMENT_REQUESTS_PER_MINUTE`, `EDGE_AI_REQUESTS_PER_MINUTE`,
`EDGE_STAFF_REQUESTS_PER_MINUTE` et `EDGE_WEBHOOK_REQUESTS_PER_MINUTE`. La clé est
regroupée par famille afin qu'un bot ne contourne pas le plafond auth en alternant
connexion, inscription et réinitialisation. Une instance Worker peut être
remplacée : cette garde ne prétend donc pas être un rate-limit global et ne
remplace pas les limitations applicatives déjà présentes.

Les requêtes cross-site, les corps trop lourds de l'assistant/transcription
(contrôle `Content-Length` au proxy puis relecture après flux), et le retour de
paiement sont rejetés dès que possible. Les routes conservent ensuite
leurs contrôles de session, d'origine, de rôle, de montant, de session et de
fournisseur : le proxy n'est jamais l'unique autorité.

## Routes anti-bot

Le contrôle commun `protectSensitiveRequest` est appelé par :

- `auth.login` ;
- `auth.register` et la vérification préalable d'inscription ;
- `auth.resend-verification` ;
- `auth.password-reset-request` et `auth.password-reset` ;
- `payments.checkout`.

Le serveur ne conserve pas la valeur du honeypot, l'e-mail ou l'IP dans le
journal de défense. Pour les événements nécessitant un sujet, seul un alias
HMAC est stocké avec `SECURITY_EVENT_PEPPER` (ou le secret de paramètres déjà
présent en repli).

WebAuthn conserve son propre protocole défi/origine/RP ID/compteur et reste
protégé par le seau auth edge ; il ne reçoit pas un second challenge Turnstile
à chaque assertion, afin de ne pas ajouter un appel Cloudflare à chaque connexion
par passkey.

### Décision globale : deux appareils actifs

Les connexions par mot de passe et par empreinte utilisent le même compteur. À
la connexion, le serveur crée ou relit un cookie `davar_device`, puis ne garde
que son empreinte SHA-256 dans `sessions.device_hash`. Les valeurs biométriques
et le cookie brut ne sont jamais enregistrés en base. Deux sessions dans le même
navigateur comptent pour un seul appareil ; une troisième identité d'appareil est
refusée avec `device_limit_reached` jusqu'à ce qu'une session d'un appareil soit
fermée ou expire. Une réinitialisation du code secret ferme toutes les sessions,
ce qui permet de récupérer proprement un compte bloqué.

La page Profil/Paramètres liste les identités actives via `GET
/api/auth/appareils`. Une personne connectée peut demander explicitement la
révocation de toutes les sessions d'un ancien appareil avec `POST
/api/auth/appareils`; l'API refuse de révoquer silencieusement l'appareil courant.

La colonne et son index sont ajoutés par `036_limite_appareils.sqlite.sql` ; la
migration ne supprime ni ne modifie les sessions historiques.

## Protection des médias et du cache

Les pages de campus/direction et les API personnalisées portent `private,
no-store`. Les fichiers ne sont jamais rendus publics : `accesRessource` vérifie
la publication, l'inscription ou l'attribution, puis `stockage.ts` produit une
URL R2 signée et bornée. Les redirections de ressource ajoutent `no-store` et
`no-referrer`, afin de ne pas transmettre une URL signée dans le Referer.

## Configuration hors Git

En staging et en production, renseigner dans le gestionnaire de secrets et de
bindings, jamais dans ce dépôt :

- `TURNSTILE_SITE_KEY` — clé publique du site ; pour le binding Worker, la
  configuration accepte aussi `DAVAR_TURNSTILE_SITE_KEY` ;
- `TURNSTILE_SECRET_KEY` — clé privée vérifiant le jeton ;
- `TURNSTILE_ALLOWED_HOSTNAMES` — hôte(s) exact(s), séparés par des virgules
  (préfixe `DAVAR_` accepté pour la valeur de binding Worker) ;
- `SECURITY_EVENT_PEPPER` — au moins 16 caractères aléatoires ;
- les trois seuils `EDGE_*` si les défauts doivent être adaptés.

L'application refuse les routes sensibles si `TURNSTILE_REQUIRED=true` mais que
les clés manquent. En local, `TURNSTILE_REQUIRED=false` peut être utilisé pour
les essais ; le honeypot et les autres garde-fous restent actifs.

## Vérification

- `npm test` inclut `tests/edge-guard.test.mjs` et `tests/security.test.mjs` ;
- `npm run typecheck` et `npm run build` valident le branchement Next ;
- `verifySecurityChain(db)` doit retourner `valid: true` après chaque recette ;
- la migration additive est `034_securite_defense.sqlite.sql`, déclarée dans
  `scripts/staging-schema.mjs` ;
- aucune migration Turso distante n'est exécutée automatiquement par les tests.

## Durcissement SaaS de l'architecture actuelle

Cette tranche reste compatible avec le campus mono-espace actuel et ne prétend
pas ouvrir encore les comptes de coachs externes. Elle ajoute :

- une durée absolue de session de 90 jours, même lorsque le renouvellement
  glissant de 30 jours est utilisé ;
- une lecture bornée des corps chunked pour les JSON, l'audio de transcription,
  les pièces de support et les webhooks ;
- un budget par compte en plus du budget IP : assistant 20/minute,
  transcription 10/minute, checkout 6/10 minutes ;
- un budget par e-mail en plus du budget d'origine pour l'inscription et la
  demande de réinitialisation ;
- la coupure du rate limit edge avant toute vérification externe Cloudflare
  Access ;
- un échantillonnage borné du journal anti-bot afin qu'une rafale ne transforme
  pas `security_events` en vecteur d'épuisement Turso ;
- `X-Robots-Tag: noindex, nofollow, noarchive` sur les espaces et réponses
  privées.

La prochaine évolution multi-coachs est documentée séparément dans
[`SECURITE-SAAS-ET-MULTI-COACH.md`](SECURITE-SAAS-ET-MULTI-COACH.md). La règle
retenue est `workspace + membership + capability`, et non un rôle global
`coach`. Aucun compte externe ni espace multi-coach n'est encore ouvert.

## Ce qui n'est pas activé

Cloudflare Access n'est pas attaché ici : surtout pas aux étudiants. Le code
`lib/server/staff-access.ts` fournit seulement une vérification optionnelle du
JWT Access ; elle reste inactive tant que `CF_ACCESS_TEAM_DOMAIN` et
`CF_ACCESS_AUD` ne sont pas tous les deux posés. Lorsqu'elle est activée au
déploiement, `proxy.ts` ne la demande que pour `/direction` et `/api/direction`,
en plus des rôles DAVAR — jamais pour `/campus`.

Workers AI, Durable Objects, SSI, PQ, AMTD, multi-agents, FHE, rotation
automatique des secrets toutes les 24 heures et empreinte silicium ne sont pas
déclarés actifs. Un futur Access/Tunnel doit rester limité aux chemins staff et
ne doit jamais être nécessaire au campus étudiant.

# DAVAR Campus — mise en service (tranche « authentification + campus réel »)

**Date : 6 octobre 2026.** Ce document décrit ce qui fonctionne *réellement*
aujourd'hui, comment le lancer, et ce qui reste interdit tant que ce n'est pas
prouvé. Il complète `REAL-LAUNCH-STATUS.md` (état d'ensemble) et
`DEPLOIEMENT-PRIVE-STAGING.md` (barrières de déploiement).

> **Résumé honnête :** l'application est désormais un vrai parcours
> compte → confirmation d'e-mail → campus → progression, et l'accès après un
> **achat Chariow externe est rattaché automatiquement** au compte vérifié.
> Tout cela est prouvé **en local** (voir « Vérifications exécutées »).
> **Rien n'est encore déployé ni branché sur le marchand** : le Pulse Chariow
> reste fermé, l'envoi d'e-mails n'est pas configuré, et aucune base hébergée
> n'a été modifiée.

## Protection ajoutée dans la tranche du 6 octobre 2026

Le choix de protection progressive est désormais branché dans `davar-app` :

- honeypot déterministe et Turnstile vérifié côté serveur sur les routes
  d'authentification sensibles ;
- `security_events` avec chaîne SHA-256, migration additive 034 et contrôle
  `verifySecurityChain` ;
- preuve d'appareil WebAuthn déjà existante et conservée, sans empreinte
  biométrique ou silicium envoyée au serveur ;
- rate limits mémoire dans `proxy.ts` avant Turso : auth 60/min, checkout 30/min,
  assistant/transcription 20/min, Direction 120/min et webhooks 30/min, sans
  Durable Object ni écriture de compteur ;
- en-têtes HTTP déterministes et `private, no-store` pour les pages/API
  personnalisées ; les URLs R2 de médias restent signées, courtes et renvoyées
  avec `no-referrer` ;
- rejet précoce de l'origine, des corps trop lourds et des retours checkout avant
  les appels coûteux, tout en conservant les contrôles d'accès applicatifs.

En staging/production, `TURNSTILE_REQUIRED=true` ferme l'action si les clés ne
sont pas présentes. Renseigner les clés dans les bindings Cloudflare, jamais dans
Git ; la recette locale ne les invente pas. Access n'est pas attaché aux
étudiants. Un vérificateur JWT optionnel existe pour le seul staff dans
`lib/server/staff-access.ts`, mais reste inactif tant que `CF_ACCESS_TEAM_DOMAIN`
et `CF_ACCESS_AUD` ne sont pas tous les deux renseignés ; IA par requête,
Durable Objects, FHE et rotation automatique des secrets restent écartés selon
`PROTECTIONS-ACTIVEES.md`. L'Access éventuel reste une barrière staff séparée,
jamais une condition d'accès des étudiants.

## 1. Ce qui fonctionne maintenant

| Fonctionnalité | État | Preuve locale |
|---|---|---|
| Catalogue public (lecture Turso) | ✅ | 4 formations affichées avec prix et lien d'achat |
| Inscription (nom, e-mail, mot de passe) | ✅ | `POST /api/auth/register` → 201 (dérivation dans le navigateur) |
| Mot de passe jamais transmis | ✅ | PBKDF2 600 000 itérations côté client, clé seule envoyée |
| Confirmation d'e-mail à usage unique (24 h) | ✅ | lien consommé une fois, rejeu refusé |
| Connexion / déconnexion par session hachée | ✅ | cookie `HttpOnly`, jeton SHA-256 en base |
| Campus protégé (cookie + validation base) | ✅ | `/campus` → 307 sans session, contenu avec session |
| Accès aux formations achetées | ✅ | 404 pour une formation non achetée |
| Rattachement automatique d'un achat Chariow | ✅ | vente enregistrée avant le compte → 1 formation activée à la confirmation |
| Contenu par modules/leçons | ✅ | modules, leçons, ressource, durée |
| Progression étudiant | ✅ | « 0 / 5 » → « 1 / 5 leçons terminées », leçon hors droit refusée (403) |
| Anti-bruteforce (par e-mail et par IP) | ✅ | 3ᵉ tentative bloquée avec délai de reprise |
| Protection CSRF (origine obligatoire) | ✅ | `POST` sans `Origin` → 403 ; origine étrangère → 403 |
| Pulse Chariow (webhook signé) | ⛔ **fermé** | `CHARIOW_ENABLE_PULSE` non activé → 503 |
| Envoi d'e-mails de confirmation | ⛔ **non configuré** | hors développement : inscription refusée (503), aucun compte fantôme |
| Paiements dans l'application (Flutterwave/MoneyFusion) | ⛔ **inactifs** | aucun encaissement possible depuis le site |
| Réinitialisation de mot de passe | ⛔ **absent** | schéma prêt (`email_tokens.purpose`) |
| Hachage délégué (mode gratuit) | ✅ | service `auth-kdf-service/` réel testé : signature, plafonds, refus |
| Comptage et protection des quotas | ✅ | `/api/internal/quota` : `kdf.operations 3/3000`, `worker.requests 4/100000` |
| E-mails gratuits par Brevo | ✅ | budget 300/jour reconnu, refus au-delà, aucune clé dans le corps |

## 2. Lancer en local (3 commandes)

Prérequis : Node.js 22.18+ (`node --version`). Aucun compte Turso, aucun secret.

```bash
cd davar-app
npm ci
npm run db:seed          # migrations 001+002 + catalogue + compte de démonstration
APP_ENV=development TURSO_DATABASE_URL="file:$PWD/dev-data/davar-dev.db" npm run dev
```

Le script `db:seed` affiche **une seule fois** le mot de passe du compte de
démonstration (`etudiant.demo@davar.local`), propriétaire d'une formation en
`staff_grant`. Il refuse de tourner si `APP_ENV` vaut `staging`/`production`,
et il ignore toute URL distante.

Autres commandes utiles :

```bash
npm run db:reset                                    # repart d'une base locale neuve
npm run db:dev                                      # applique seulement les migrations
node --experimental-strip-types scripts/simulate-chariow-sale.mjs prd_6wx1czzp acheteur@exemple.com sal_0001
npm test                                            # 18 tests Node (auth, ledger, signature)
npm run test:sql                                    # 20 tests SQLite/schéma
npm run typecheck                                   # tsc --noEmit
npm run build -- --webpack                          # build Next de production
npm run build:vinext                                # build de la cible Cloudflare Workers
```

En développement, faute d'envoi d'e-mail, l'API renvoie le lien de
confirmation dans la réponse (`devVerificationUrl`) : c'est **le seul endroit**
où ce lien sort vers le navigateur, et cela disparaît hors `APP_ENV=development`.

## 3. Variables d'environnement

Voir `.env.example` (versionné, sans secret) : environnement, base Turso,
itérations PBKDF2, envoi d'e-mail, diagnostic, Pulse Chariow et seuils
`EDGE_*` du rate limit mémoire. Règles :

- `APP_ENV` absent → production si `NODE_ENV=production`, sinon développement ;
  toute autre valeur est refusée.
- `staging` exige un hôte contenant `staging` ; `production` **refuse** un hôte
  contenant `staging` ; le jeton et l'hôte attendu sont obligatoires.
- Le mode fichier (`file:…`) est refusé hors développement.

## 4. Base de données et migrations

- `turso/migrations/001_core.sqlite.sql` : cœur (comptes, sessions, formations,
  achats vérifiés, livraisons Pulse, inscriptions, intentions de paiement).
- `turso/migrations/002_auth_campus.sqlite.sql` : **additive** — jetons
  d'e-mail, compteurs de débit, modules, leçons, progression, colonnes
  descriptives. Aucune suppression, aucune donnée insérée, aucun compte fictif.
- `scripts/dev-db.mjs` : applique les migrations à la base **locale** et
  enregistre les empreintes dans `schema_migrations`.
- `scripts/staging-schema.mjs` : manifeste fermé pour le staging hébergé
  (empreinte SHA-256 et nombre de DDL revus par migration, refus de toute
  instruction destructive, confirmation tapée à la main, une transaction par
  migration). Il n'a **pas été exécuté** : aucun accès Turso staging ici.
- `test_migrations_manifest.py` vérifie en continu que les fichiers de
  migration correspondent exactement au manifeste revu.
- `turso/schema.sql` (historique) reste **à ne pas appliquer**.

## 5. Parcours étudiant, pas à pas

1. L'étudiant achète sur la boutique Chariow (lien de `trainings.buy_url`).
2. Le Pulse signé enregistre la vente (`verified_purchases`) — *quand il sera
   activé*. Le lien produit → formation vient de Turso, jamais du Pulse.
3. L'étudiant crée son compte avec **la même adresse e-mail** que l'achat.
4. Il confirme son adresse (`/verifier-email?token=…`, usage unique, 24 h).
   C'est à cet instant précis que `claimPurchasesForVerifiedUser` rattache les
   achats : jamais avant, et idempotent (aucun doublon d'inscription).
5. Il se connecte : `/campus` liste ses formations, `/campus/formation/<id>`
   affiche modules et leçons, la progression est enregistrée côté serveur.
6. Un compte sans achat voit un campus vide avec l'explication — jamais un
   accès, jamais une fausse formation.

Cas « achat avant création du compte » : couvert par les tests et vérifié en
local (vente enregistrée d'abord, accès accordé à la confirmation).

## 6. Activer le Pulse Chariow (procédure, pas encore faite)

À faire **uniquement** après : base staging migrée, e-mails de confirmation
opérationnels, et un achat d'essai réel de bout en bout. Ordre :

1. Renseigner `CHARIOW_PULSE_SECRET` (`whsec_…`), `CHARIOW_PULSE_ID`
   (`pulse_…`), `CHARIOW_API_KEY` (`sk_…`), `CHARIOW_STORE_ID` (`str_…`)
   côté serveur (jamais dans le dépôt).
2. Mapper chaque produit (`trainings.chariow_product_id`) sur la bonne
   formation, avec le prix exact en base.
3. Créer le Pulse marchand vers `https://<domaine>/api/chariow/pulse`,
   événement `successful.sale`, puis passer `CHARIOW_ENABLE_PULSE=true`.
4. Tester : vente réelle de faible montant, vérifier `verified_purchases`,
   `pulse_deliveries`, et l'inscription après confirmation d'e-mail.
5. Vérifier les cas d'échec : signature invalide (401), rejeu (idempotent),
   produit inconnu (503, aucune écriture), remboursement/litige (politique de
   retrait **pas encore écrite**).

Tant que le drapeau est `false`, la route répond 503 : c'est volontaire, une
livraison Chariow n'est jamais acquittée sans écriture durable.

## 7. E-mails de confirmation

Le seul mode supporté est `MAILER_KIND=apps_script`, avec
`MAIL_APPS_SCRIPT_URL` (https) et `MAIL_APPS_SCRIPT_TOKEN` (16 caractères min).
Le script Google doit **vérifier ce secret** avant d'envoyer ; il reçoit
`{secret, to, subject, text}`. Sans configuration : hors développement,
l'inscription est refusée (503) plutôt que de créer un compte invérifiable.

## 8. Gratuité : architecture retenue

Voir **[`ARCHITECTURE-GRATUITE.md`](ARCHITECTURE-GRATUITE.md)** : briques
gratuites retenues (Cloudflare Workers Free, Turso Free, Brevo Free, R2,
service de hachage auto-hébergé), budget de charge à 3 000 étudiants actifs,
mécanismes de protection des quotas, ordre de mise en service et signaux de
révision chiffrés. En résumé : à 3 000 étudiants actifs, le site consomme ~36 %
des requêtes gratuites, la base ~9 % des écritures et ~2 % des lectures.

## 8bis. Déploiement (cible Cloudflare Workers) — point de blocage levé

Les deux builds passent sur cette branche : `npm run build -- --webpack`
(Next de production) et `npm run build:vinext` (cible Workers, toutes les
routes présentes, aucune dépendance Node native embarquée — le client libSQL
local est chargé par import dynamique non résolu, donc absent du paquet).

**Le hachage ne bloque plus le plan gratuit** : il est délégué au service
`auth-kdf-service` (voir §8). Mesures de référence sur cette machine
(`pbkdf2-hmac-sha256`, 32 octets dérivés), qui justifient la délégation :

| Itérations | Coût CPU mesuré | Compatible Workers Free (10 ms CPU/requête) |
|---|---|---|
| 100 000 | ~19 ms | ❌ |
| 210 000 (plancher appliqué) | ~40 ms | ❌ |
| 600 000 (défaut, recommandation OWASP) | ~121 ms | ❌ |

Décision retenue (gratuite, sans compromis sur le hachage) : **Workers Free
pour le site + service de hachage délégué sur une offre gratuite en CPU
mensuel**. Alternatives conservées si un jour nécessaire : Workers Paid (5 $) ou
un hôte Node unique. `AUTH_PBKDF2_ITERATIONS` refuse toute valeur < 210 000 hors
développement, et `/api/internal/quota` affiche le mode de hachage actif.

Étapes de déploiement (après accord) : `cloudflare.config.ts` (Worker
`davar-campus-next-staging-2026`, secrets saisis dans le tableau de bord,
`previewUrls:false`), protection Cloudflare Access *avant* ouverture, migration
staging avec `scripts/staging-schema.mjs --inspect` puis `--apply`, puis
recette complète. Le Pulse marchand reste désactivé pendant ces tests.

## 9. Sécurité — ce qui est en place, ce qui manque

En place : mot de passe haché PBKDF2-HMAC-SHA256 salé (jamais journalisé),
jetons de session/e-mail stockés en SHA-256, comparaisons en temps constant,
cookie `HttpOnly`/`SameSite=Lax`/`Secure` hors développement, contrôle
d'origine obligatoire sur toute requête modifiante, limitation de débit en base
(clé hachée : ni e-mail ni IP en clair), compte non vérifié = aucun accès
cours, suspension = sessions invalidées, échec en mode fermé partout.

Manque encore : réinitialisation de mot de passe (schéma prêt, parcours non
codé), vérification de session à la rotation d'appareil/2FA, politique de
retrait en cas de remboursement Chariow, journalisation d'audit, purge/copie de
sauvegarde et rétention, tests de charge, revue sécurité externe.

Argon2id n'est pas utilisé : il n'existe pas d'implémentation sûre et portable
(Node + Workers) sans dépendance native. PBKDF2 à 600 000 itérations est la
recommandation OWASP pour PBKDF2-HMAC-SHA256 ; le passage à Argon2id est à
revoir avec l'hébergement retenu.

## 10. Vérifications exécutées (6 octobre 2026)

- `npm test` → **50 tests réussis** : signature Pulse, comparaison Pulse/Get
  Sale, noyau d'auth (inscription, confirmation, session, suspension, débit,
  expiration), ledger Chariow (produit inconnu et montant divergent refusés,
  accès accordé seulement après confirmation), garde-fous HTTP (origine,
  tolérance d'aperçu limitée au développement, liens d'e-mail, corps borné),
  **service de hachage réel** (signature HMAC, horodatage, plafond, tailles) et
  **protection des quotas / envoi Brevo** (budgets, verdicts, refus au-delà) et
  **dérivation côté client** (anti-énumération, poivre, refus croisés de schémas).
- `npm run test:sql` → **25 tests réussis** : schéma 001+002, contraintes,
  absence de données semées, manifeste de migration staging.
- `npm run typecheck` → réussi. `npm run build -- --webpack` → réussi (toutes
  les routes listées). `npm run build:vinext` → réussi.
- Parcours réel sur le serveur de développement avec base locale :
  inscription → 403 sans `Origin`, lien de confirmation consommé une seule
  fois, connexion, `/campus` 307 sans cookie, campus avec formation, 404 sur
  formation non achetée, progression « 1 / 5 », leçon hors droit refusée (403),
  achat simulé avant création du compte → « 1 formation activée ».
- **Preuve du mode gratuit** : parcours reproduit à l'identique dans le serveur
  de développement — paramètres publics (600 000 itérations), dérivation locale,
  inscription, confirmation d'e-mail, connexion, campus : **le mot de passe n'est
  jamais transmis** et le serveur ne paie qu'une vérification brève. Les comptes
  hérités (`server-v1`) continuent de fonctionner, et `/api/internal/quota`
  affiche la consommation réelle (`worker.requests`, `kdf.operations`).
- **Non testé (et non testable ici)** : Pulse Chariow réel, `GET /v1/sales`,
  envoi d'e-mail réel, transactions Turso hébergées, comportement à chaud sous
  Workers, quotas facturés par les fournisseurs, restauration de sauvegarde. À
  faire en environnement privé avant toute ouverture au public.

## 11. Mise à jour du 7 octobre 2026 — tout brancher, écran par écran

Deuxième tranche, même branche `arena/09f3da07-davar-campus`. Elle répond à la
consigne du propriétaire : **« tout brancher : assistants et absolument tout »**,
en gardant la fidélité au prototype (95 vues) comme règle de conduite.

### L'Espace Direction est complet (22 écrans, ceux du prototype)

| Écran | Ce qu'il fait réellement |
|---|---|
| Vue d'ensemble | état du campus, alarmes, et ce que la plateforme ne fait pas encore |
| Analytics | leçons terminées, progression moyenne **par formation**, réussite aux évaluations, activité 14 jours |
| Santé technique | chaque service dit s'il est relié ou en attente ; quotas du jour ; traces achats/webhooks/exports/purges |
| Analyse des assistants | qui répond et pourquoi, requêtes par jour et par fournisseur, questions par formation, base de connaissances |
| Badges & distinctions | qui a reçu quel badge, quel jour, par quelle règle ou quelle main ; ce que personne n'a encore reçu |
| Activité des étudiants | connexions 30 j, dernière activité (toutes traces), questions posées |
| Formations, Ressources, Devoirs | création, publication, structure, ressources, corrections |
| Étudiants, Conversations, Avis, Certificats | accès, réponses, avis, demandes de certificat |
| Récompenses | catalogue préconfiguré, attribution manuelle motivée, réglages du moteur d'assiduité |
| Ventes | achats vérifiés, chiffre d'affaires **par devise**, chaîne paiement → webhook → compte → formation |
| Cycle de vie, Équipe, Assistant virtuel, Exports, E-mails, Intégrations, Réglages, Vue test | inchangés ou complétés |
| Activités de l'équipe | journal fermé des actions du staff, actions importantes alertées, manager sans les gestes du propriétaire |

### Les moteurs qui tournent maintenant

- **Assiduité** : rappels après absence (textes du propriétaire, un cycle à la
  fois) et distinctions du temps (Régularité, Persévérance, Retour en Force),
  calculés sur l'historique réel des jours travaillés. Côté étudiant, le passage
  se fait à la visite du campus (au plus une fois toutes les dix minutes) ;
  côté Direction, le propriétaire peut vérifier le cycle à la demande.
- **Journal de l'équipe** (migration 016) : vocabulaire **fermé**, action refusée
  = action non écrite, alerte au propriétaire et aux managers pour les gestes
  lourds — jamais chez leur auteur.
- **Ventes** : chaque ligne vient d'un reçu vérifié par le webhook signé ; les
  totaux ne mélangent jamais deux devises ; les acheteurs sans compte sont
  annoncés comme une file à surveiller.
- **Vue test** : réservée au propriétaire, huit comptes de test marqués
  `is_test`, jamais connectables, exclus de **tous** les chiffres.

### Migrations ajoutées (aucune destructive)

- **015** : `badge_awards.note` — le motif d'une attribution manuelle (le
  prototype l'exige : « Motif (consigné dans l'historique) »).
- **016** : `staff_events` — le journal de l'équipe (table + 2 index).
- **034** : `security_events` — journal de défense à chaîne SHA-256 (table + 2
  index), sans ligne semée ni donnée personnelle en clair.
- Manifeste `staging-schema.mjs` : **34 migrations, 62 tables attendues**,
  empreintes et nombre de DDL revus. `test_migrations_manifest.py` continue de
  refuser tout écart.

### Vérifications exécutées (7 octobre 2026)

- `npm test` → **173 tests réussis** (22 fichiers), dont les nouveaux : santé
  technique et assistants, badges et activité, ventes, analytics, assiduité,
  passage étudiant, journal de l'équipe.
- `npm run test:sql` → **25 tests réussis**. `npm run build` → réussi.
  Manifeste v16 → 49 tables.
- **Recette de vue test** (`npm run recette:vue-test`, 27 contrôles verts) : un
  VRAI serveur, une VRAIE connexion du propriétaire (PBKDF2 600 000 itérations
  comme le navigateur), les huit comptes de test, les vues Coach et Analyste, et
  l'ouverture des 22 écrans. Elle refuse de tourner sur une base hébergée
  (`file:…dev-data/` exigé).

### La dictée vocale des avis — les deux moteurs (7 octobre 2026)

Les avis se donnent **écrits ou dictés**, et la dictée a deux moteurs, choisis dans
Direction → Assistant virtuel :

- **Whisper large-v3 via Groq** (défaut, « recommandé » comme dans le prototype) :
  la voix est transcrite en ligne, l'étudiant n'a rien à télécharger ; 2 000
  transcriptions et 28 800 secondes d'audio par jour au palier gratuit (même clé
  `GROQ_API_KEY` que l'assistant, plafonds distincts).
- **Whisper dans le navigateur** : le modèle (≈ 41 Mo) se télécharge une seule fois
  puis la transcription se fait sur l'appareil — l'enregistrement ne quitte jamais
  le téléphone.

**Le second sert aussi de repli** : clé absente, plafond du jour atteint, moteur
muet — l'étudiant se voit proposer la transcription sur son appareil. Un avis
obligatoire n'est jamais bloqué. Dans les deux cas, **l'enregistrement n'est jamais
conservé** ; seul le texte l'est, et la fiche indique son origine.

### Toujours pas branché (et dit tel quel dans l'application)

- **Envoi des e-mails** (Google Apps Script) — l'inscription est refusée plutôt
  que de créer un compte invérifiable. Le lien d'invitation est montré au
  propriétaire pour qu'il le transmette lui-même.
- **Stockage des fichiers** (R2) — dépôt des livres, audios et photos de profil :
  refus propre, message clair, aucun fichier perdu.
- **Push navigateur** — la préférence est enregistrée et la cloche reçoit tout ;
  l'envoi lui-même viendra avec le service d'envoi.
- **Pulse Chariow** — circuit codé et testé en local, drapeau fermé : à n'activer
  qu'après la recette sur le compte marchand.

Ces quatre branchements se vérifient **sur la machine du propriétaire**, sans jamais
transmettre un secret : `npm run recette:services` (voir `MISE-EN-PRODUCTION.md`, section 4).
Le script interroge les quatre services réels et n'affiche que des verdicts — un service en
attente n'est pas un échec, un service branché qui ne répond pas en est un. Les valeurs mal
collées (identifiant de compte, nom du seau, adresse du relais, jeton) sont nommées avant tout
appel réseau : ce sont elles qui produisent des pannes silencieuses.

# DAVAR Campus — mise en service (tranche « authentification + campus réel »)

**Date : 6 octobre 2026.** Ce document décrit ce qui fonctionne *réellement*
aujourd'hui, comment le lancer, et ce qui reste interdit tant que ce n'est pas
prouvé. Il complète `REAL-LAUNCH-STATUS.md` (état d'ensemble) et
`DEPLOIEMENT-PRIVE-STAGING.md` (barrières de déploiement).

> **Résumé honnête :** l'application est désormais un vrai parcours
> compte → confirmation d'e-mail → campus → progression, et **FedaPay est la
> voie de paiement active**. La page `/achat/<identifiant>` accepte un invité ou
> un compte connecté ; le serveur décide du montant et vérifie la transaction
> avant d'ouvrir la formation.
>
> Le code est prouvé **en local** (voir « Vérifications exécutées »). **Rien
> n'est encore déployé ni branché sur un compte FedaPay sandbox réel dans cette
> session** : les bindings privés, l'envoi d'e-mails réel et la base hébergée
> restent à configurer hors Git. Chariow est conservé pour l'historique et n'est
> pas requis ; Flutterwave, MoneyFusion et CinetPay sont exclus du chemin actif.

## Mise à jour paiement — FedaPay

1. Poser hors dépôt `FEDAPAY_ENVIRONMENT` (`sandbox` d'abord),
   `FEDAPAY_API_KEY`, `FEDAPAY_PUBLIC_KEY` et `FEDAPAY_WEBHOOK_SECRET` dans les
   bindings Cloudflare ou l'environnement local protégé.
2. Appliquer la migration 035 après l'inventaire staging, puis activer
   FedaPay dans Direction. Le secret API, la clé publique et le secret webhook
   ne sont jamais renvoyés à la page externe ; l'écran Direction n'en conserve
   pas de copie dans ses props client.
3. Déclarer `https://<domaine>/api/fedapay/webhook` chez FedaPay et autoriser
   le domaine pour Checkout.js.
4. Réaliser une transaction sandbox complète : intention serveur, Checkout.js,
   callback non suffisant à lui seul, relecture serveur, webhook signé, rejeu
   idempotent, compte guest et lien d'activation. Ne passer en `live` qu'après
   cette preuve.

## Protection ajoutée dans la tranche du 6 octobre 2026

Le choix de protection progressive est désormais branché dans `davar-app` :

- honeypot déterministe et Turnstile vérifié côté serveur sur les routes
  d'authentification sensibles ;
- `security_events` avec chaîne SHA-256, migration additive 034 et contrôle
  `verifySecurityChain` ;
- preuve d'appareil WebAuthn déjà existante et conservée, sans empreinte
  biométrique ou silicium envoyée au serveur.

En staging/production, `TURNSTILE_REQUIRED=true` ferme l'action si les clés ne
sont pas présentes. Renseigner les clés dans les bindings Cloudflare, jamais dans
Git ; la recette locale ne les invente pas. Les couches Access étudiant, IA,
Durable Objects, FHE et rotation automatique des secrets restent écartées selon
`PROTECTIONS-ACTIVEES.md`.

### Corrections auth de la tranche actuelle

- Connexion, renvoi de confirmation et demande de réinitialisation utilisent un
  seul widget actif par action. La réussite Turnstile n'est pas effacée par une
  réponse d'erreur ; un nouveau jeton n'est demandé qu'au démarrage explicite
  d'une tentative distincte.
- La fenêtre « Mot de passe oublié » contient son propre champ e-mail, réutilise
  l'adresse déjà saisie, reste neutre quant à l'existence du compte et affiche
  un toast sans emoji. Une adresse inconnue ne reçoit jamais de lien ni de jeton ;
  une information anti-abus Apps Script, sans lien, peut être envoyée au plus une
  fois par jour pour cette adresse et reste limitée par origine. Elle indique
  calmement que les demandes frauduleuses ou répétées peuvent être signalées et
  bloquées.
- La session serveur expire après trente minutes d'inactivité. La migration 036
  historique conserve le hash opaque et son index ; la migration 038 ajoute le
  libellé navigateur / système. La migration 037 historique est conservée dans
  le manifeste. Aucun plafond « deux appareils » n'est déduit d'un fingerprint.
  L'inventaire **Appareils** affiche l'appareil courant et les métadonnées descriptives ;
  l'action **Révoquer l’accès** n'est disponible que sur l'autre appareil pour libérer son emplacement.
- Le diagnostic Edge et la différence entre l'ancien hôte `campus-davar` et le
  Worker configuré sont consignés dans `AUTH-APPAREILS.md`.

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
| Achat FedaPay guest ou connecté | ✅ local | transaction relue serveur → compte retrouvé/créé → formation activée de façon idempotente |
| Rattachement Chariow historique | ✅ conservé | compatible, mais facultatif et hors voie active |
| Contenu par modules/leçons | ✅ | modules, leçons, ressource, durée |
| Progression étudiant | ✅ | « 0 / 5 » → « 1 / 5 leçons terminées », leçon hors droit refusée (403) |
| Anti-bruteforce (par e-mail et par IP) | ✅ | 3ᵉ tentative bloquée avec délai de reprise |
| Protection CSRF (origine obligatoire) | ✅ | `POST` sans `Origin` → 403 ; origine étrangère → 403 |
| FedaPay (Checkout.js + webhook signé) | ✅ code local · ⛔ bindings réels à poser | `/api/fedapay/webhook` vérifie, relit et dédoublonne |
| Envoi d'e-mails de confirmation | ⛔ **non configuré** | hors développement : inscription refusée (503), aucun compte fantôme |
| Paiements FedaPay dans l'application | ✅ code local · ⛔ sandbox réel à tester | aucune carte ni mobile money ne transite par DAVAR |
| Réinitialisation de mot de passe | ✅ code local · ⛔ e-mail réel à vérifier | lien à usage unique, Turnstile et confidentialité |
| Hachage délégué (mode gratuit) | ✅ | service `auth-kdf-service/` réel testé : signature, plafonds, refus |
| Comptage et protection des quotas | ✅ | `/api/internal/quota` : `kdf.operations 3/3000`, `worker.requests 4/100000` |
| E-mails par le fournisseur sélectionné | ✅ | Google Apps Script actuellement actif, budget journalier protégé, migration par adaptateur HTTPS prévue |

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
npm test                                            # 321 tests Node (auth, ledger, campus)
npm run test:sql                                    # 26 tests SQLite/schéma
npm run typecheck                                   # tsc --noEmit
npm run build -- --webpack                          # build Next de production
npm run build:vinext                                # build de la cible Cloudflare Workers
```

En développement, faute d'envoi d'e-mail, l'API renvoie le lien de
confirmation dans la réponse (`devVerificationUrl`) : c'est **le seul endroit**
où ce lien sort vers le navigateur, et cela disparaît hors `APP_ENV=development`.

## 3. Variables d'environnement

Voir `.env.example` (versionné, sans secret) : environnement, base Turso,
itérations PBKDF2, envoi d'e-mail, diagnostic et FedaPay. Chariow n'est qu'une
compatibilité historique facultative. Règles :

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

## 5. Parcours étudiant FedaPay, pas à pas

1. La page de vente externe ouvre `https://<domaine>/achat/<identifiant>`.
   L'identifiant est public ; aucun secret et aucun montant ne viennent de cette
   page.
2. Le serveur relit la formation publiée, son prix et `XOF`, crée une intention
   et une transaction FedaPay. La réponse au navigateur ne contient que
   l'identifiant de transaction, la clé publique et l'environnement.
3. Checkout.js FedaPay présente les cartes et les moyens mobile money. DAVAR ne
   collecte ni numéro de carte ni numéro mobile.
4. Le callback navigateur peut demander une relecture, mais il ne constitue
   jamais une preuve à lui seul. Le serveur vérifie le statut, le montant, la
   devise, la référence métier et la transaction FedaPay.
5. Le webhook `/api/fedapay/webhook` vérifie `t=…,s=…` sur le corps brut,
   relit FedaPay et applique une attribution idempotente. Un guest crée ou
   retrouve son compte par e-mail ; un compte connecté garde son rattachement.
6. Le guest reçoit un lien de confirmation d'adresse puis choisit son code
   secret. Aucun mot de passe n'est envoyé. Une formation ne s'ouvre qu'après la
   preuve serveur.

Cas « paiement avant activation du compte » : couvert par les tests et vérifié
localement. Chariow peut encore relire les anciennes ventes, mais aucune
formation FedaPay ne dépend d'un identifiant Chariow.

## 6. Tester puis activer FedaPay

À faire **uniquement** après migration staging, envoi d'e-mails opérationnel et
vérification de l'origine publique. Ordre :

1. Poser hors dépôt `FEDAPAY_ENVIRONMENT=sandbox`, `FEDAPAY_API_KEY`,
   `FEDAPAY_PUBLIC_KEY` et `FEDAPAY_WEBHOOK_SECRET` dans les bindings privés.
2. Ouvrir la configuration Direction, vérifier que les clés sont indiquées comme
   posées sans être relues dans le navigateur, puis activer FedaPay.
3. Déclarer `https://<domaine>/api/fedapay/webhook` dans le compte FedaPay et
   autoriser l'origine de Checkout.js.
4. Effectuer un achat sandbox de bout en bout : guest, compte connecté, retour
   fermé, webhook signé, montant/devise incorrects, signature invalide et rejeu.
5. Vérifier dans la base `payment_intents`, `payment_events`,
   `verified_purchases` et `enrollments`. Tester ensuite le lien d'activation
   Apps Script.
6. Passer en `live` seulement après revue du journal, des frais/règlements et
   d'une transaction sandbox complète. Aucun secret ne doit entrer dans Git.

## 7. E-mails de confirmation

Le mode actuellement sélectionné est `MAILER_KIND=apps_script`, avec
`MAIL_APPS_SCRIPT_URL` (https) et `MAIL_APPS_SCRIPT_TOKEN` (16 caractères min).
Le script Google doit **vérifier ce secret** avant d'envoyer ; il reçoit
`{secret, to, subject, text}`. Une migration peut sélectionner `MAILER_KIND=http`
et `MAILER_HTTP_URL`/`MAILER_HTTP_TOKEN` pour un relais d’adaptation HTTPS
(open source, gratuit ou payant) qui reçoit `{to, subject, text}` avec un jeton
Bearer et répond `{ok:true}` ou `{envoye:true}`. Sans configuration : hors
développement, l'inscription est refusée (503) plutôt que de créer un compte
invérifiable.

## 8. Gratuité : architecture retenue

Voir **[`ARCHITECTURE-GRATUITE.md`](ARCHITECTURE-GRATUITE.md)** : briques
gratuites retenues (Cloudflare Workers Free, Turso Free, Google Apps Script, R2,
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
recette complète. FedaPay reste fermé jusqu'à la pose des bindings privés et la réussite de la transaction sandbox.

## 9. Sécurité — ce qui est en place, ce qui manque

En place : mot de passe haché PBKDF2-HMAC-SHA256 salé (jamais journalisé),
jetons de session/e-mail stockés en SHA-256, comparaisons en temps constant,
cookie `HttpOnly`/`SameSite=Lax`/`Secure` hors développement, contrôle
d'origine obligatoire sur toute requête modifiante, limitation de débit en base
(clé hachée : ni e-mail ni IP en clair), compte non vérifié = aucun accès
cours, suspension = sessions invalidées, échec en mode fermé partout.

Manque encore : vérification de session à la rotation d'appareil/2FA, politique
de retrait en cas de remboursement, audit métier complet, purge/copie de
sauvegarde et rétention, tests de charge, revue sécurité externe et validation
réelle de l'e-mail / des bindings privés.

Argon2id n'est pas utilisé : il n'existe pas d'implémentation sûre et portable
(Node + Workers) sans dépendance native. PBKDF2 à 600 000 itérations est la
recommandation OWASP pour PBKDF2-HMAC-SHA256 ; le passage à Argon2id est à
revoir avec l'hébergement retenu.

## 10. Vérifications exécutées (6 octobre 2026)

- `npm test` → **321 tests réussis** : authentification, catalogue, migrations,
  FedaPay guest/connecté, signature, idempotence, santé technique, ventes,
  sécurité, sessions de contexte, appairage QR, invitations et protection des secrets.
- `npm run test:sql` → **26 tests réussis** : schéma, contraintes, absence de
  données semées et manifeste de migration staging v39.
- `npm run typecheck` → réussi. `npm run build` → réussi avec les routes
  `/achat/[id]`, `/api/payments/checkout` et `/api/fedapay/webhook`.
- `npm run rehearsal:staging` → **39 migrations et 66 tables**, clés étrangères,
  idempotence et absence de migration en attente validées ; v36 et v37 historiques
  sont reconnus avant la migration descriptive v38 et le registre QR v39.
- **Non testé ici** : bindings FedaPay réels, transaction sandbox, webhook sur
  un compte marchand, envoi Apps Script réel, transactions Turso hébergées,
  comportement à chaud sous Workers, frais/règlements et déploiement. Ces
  contrôles nécessitent les accès privés du propriétaire et ne doivent pas
  recevoir de secret dans ce dépôt.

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
| Ventes | achats vérifiés, chiffre d'affaires **par devise**, chaîne paiement → preuve serveur → compte → formation |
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
- Manifeste `staging-schema.mjs` : **39 migrations, 66 tables attendues**,
  empreintes et nombre de DDL revus. Les reçus historiques v36/v37 sont
  conservés ; v38 ajoute les métadonnées descriptives et v39 le registre des
  défis QR à usage unique. `test_migrations_manifest.py` continue de refuser
  tout écart ; la migration 035 conserve les tables historiques sous `*_legacy`.

### Vérifications exécutées (7 octobre 2026)

- La suite actuelle (`npm test`) et les tests SQL sont décrits dans l'addendum
  paiement ci-dessus ; ils couvrent désormais la voie FedaPay et la migration
  035.
- `npm run build` et `npm run rehearsal:staging` sont validés : manifeste v39,
  66 tables, avec les reçus v36 et v37 historiques réconciliés et l’appairage QR
  contrôlé.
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
- **FedaPay réel** — circuit codé et testé en local, bindings absents dans cette
  session : à activer après la recette sandbox et le webhook signé.

Ces quatre branchements se vérifient **sur la machine du propriétaire**, sans jamais
transmettre un secret : `npm run recette:services` (voir `MISE-EN-PRODUCTION.md`, section 4).
Le script interroge les quatre services réels et n'affiche que des verdicts — un service en
attente n'est pas un échec, un service branché qui ne répond pas en est un. Les valeurs mal
collées (identifiant de compte, nom du seau, adresse du relais, jeton) sont nommées avant tout
appel réseau : ce sont elles qui produisent des pannes silencieuses.

# DAVAR Campus — mise en service

**Date de référence : 6 octobre 2026 · branche de travail : FedaPay**

Ce document décrit le parcours actuellement retenu, les preuves locales disponibles
et les opérations qui restent obligatoires avant une ouverture publique. Il ne
remplace pas les secrets du propriétaire et ne prétend pas qu'un paiement réel a
été effectué.

## Résumé honnête

- La vente active passe par la page publique **`/achat/<identifiant>`**.
- Le prestataire actif est **FedaPay** : création de transaction côté serveur,
  Checkout.js côté navigateur, webhook signé et relecture serveur avant toute
  attribution.
- Un visiteur peut acheter sans compte préalable. Après confirmation, DAVAR
  retrouve ou crée le compte lié à l'adresse e-mail et envoie un lien d'activation
  pour choisir le code secret ; aucun mot de passe n'est envoyé.
- Chariow est conservé uniquement pour l'historique et la compatibilité de
  données. Il n'est pas requis pour publier ou vendre une nouvelle formation.
- Flutterwave, MoneyFusion et CinetPay ne sont pas des voies opérationnelles.
  Leurs modules historiques ne doivent pas être réactivés implicitement.
- Les tests et la compilation restent locaux, mais la migration de schéma
  **v37 de production est maintenant prouvée** par un reçu opérateur séparé :
  versions 1–36 déjà présentes, `037_affectations_staff.sqlite.sql` appliquée
  (2 DDL), `staff_student_assignments` et 65 tables vérifiées, sans écriture de
  compte, étudiant, formation, paiement ou droit.
- **Aucun binding FedaPay réel, aucune transaction sandbox, aucun contrôle Apps
  Script réel et aucun déploiement Cloudflare n'ont été réalisés dans cette
  session.** La preuve v37 ne vaut pas recette applicative.

## Preuve opérateur récente

Depuis une archive Windows fraîche extraite dans un chemin court :

- `npm ci --no-audit --no-fund` a réussi et l'import `ws` est fonctionnel ;
- `npm run typecheck` a terminé avec le code 0 ;
- `npm test` a terminé avec le code 0 : **322 tests, 319 réussis, 3 ignorés** ;
- `scripts/run-production-schema.ps1 -Apply` a appliqué v37 après la
  confirmation manuelle exacte et a vérifié 65 tables.

La suite du checkout synchronisé valide `npm test` **325/325**, `npm run test:sql`
**25/25** et le test dédié `admin`/`staff`/`student`/rôle inconnu. La
connexion Cloudflare opérateur est valide et le `dry-run` de production s'est
terminé par `Dry run complete` après un build vinext complet. Le reçu affiche
cependant `TURNSTILE_SITE_KEY` et `TURNSTILE_ALLOWED_HOSTNAMES` vides ; les
routes d'authentification restent donc fermées jusqu'à la configuration
Turnstile et des bindings privés nécessaires. Aucun upload ni déploiement réel
n'est encore prouvé.

## 1. Preuves locales

Depuis `davar-app` :

```bash
npm ci
npm run typecheck
npm test
npm run test:sql
npm run build
npm run rehearsal:staging
```

État validé sur cette branche :

| Contrôle | Résultat |
|---|---:|
| Suite Node | **316 tests réussis, 0 échec** |
| Schéma SQLite / manifeste | **25 tests réussis** |
| TypeScript | réussi |
| Build Next.js | réussi |
| Répétition staging locale | **37 migrations, 65 tables, idempotence validée** |
| Schéma Turso production | **v37 appliquée, 65 tables vérifiées, aucune donnée métier écrite** |
| Transaction FedaPay sandbox | non exécutée |
| Webhook FedaPay marchand | non exécuté |
| Déploiement `workers.dev` | non exécuté |

La répétition staging utilise une base temporaire locale et ne réalise aucune
écriture distante.

## 2. Protection anti-robot Cloudflare

En dehors du développement, DAVAR exige Turnstile pour la connexion, l'inscription et la
réinitialisation. Le widget doit être créé dans le compte Cloudflare qui porte le Worker, avec
l'hôte public exact (actuellement `campus-davar.davaracademie.workers.dev`) et le mode géré.

Renseigner ensuite localement, sans jamais les transmettre dans le chat :

```text
TURNSTILE_SITE_KEY=...
TURNSTILE_SECRET_KEY=...
TURNSTILE_ALLOWED_HOSTNAMES=campus-davar.davaracademie.workers.dev
```

La clé publique est injectée dans le Worker comme binding texte ; le secret est envoyé comme
secret chiffré. Une nouvelle publication est nécessaire après l'ajout des clés. Sans les deux,
le serveur refuse fermé — il ne laisse pas passer une connexion sans contrôle.

## 3. Parcours FedaPay

1. Une page de vente externe ouvre `https://<domaine>/achat/<identifiant>`.
   L'identifiant désigne seulement la formation ; le prix n'est jamais accepté
   depuis le navigateur.
2. DAVAR relit la formation publiée dans Turso, son contenu, son prix et la
   devise `XOF`, puis crée une intention `pending`.
3. DAVAR crée la transaction FedaPay. Le navigateur ne reçoit que l'identifiant
   de transaction, la clé publique et l'environnement `sandbox` ou `live`.
4. Checkout.js FedaPay recueille les moyens activés sur le compte marchand
   (Mobile Money, cartes et autres moyens disponibles). DAVAR ne filtre pas le
   moyen et ne recueille ni numéro de carte ni numéro mobile.
5. Le callback navigateur renvoie vers `/achat/<identifiant>`, mais il n'est pas
   une preuve suffisante. Le serveur relit la transaction FedaPay et compare le
   statut, le montant, `XOF`, la référence métier et la formation.
6. `/api/fedapay/webhook` vérifie la signature `t=…,s=…` sur le corps brut,
   relit à nouveau la transaction puis applique l'attribution idempotente.
7. L'accès est inscrit dans `enrollments` et le reçu dans
   `verified_purchases`. Les événements traités sont conservés dans
   `payment_events`.

Une réponse navigateur, une URL de retour ou une notification non signée ne peut
jamais ouvrir seule un accès.

### Lien à placer sur la page de vente ou le site

Le lien public à placer sur le bouton « Acheter » est toujours :

```text
https://<domaine-public-DAVAR>/achat/<training-id>
```

`<training-id>` est l'identifiant de la formation publiée dans la table
`trainings` (par exemple `t-orateur` dans le catalogue de référence), pas un
identifiant produit Chariow comme `prd_…`. La page externe ne contient aucune
clé FedaPay : elle ne fait que diriger vers cette page DAVAR. Le serveur crée
ensuite la transaction et utilise la même page `/achat/<training-id>` comme URL
de retour. Le webhook FedaPay reste une URL séparée :
`https://<domaine-public-DAVAR>/api/fedapay/webhook`.

Il faudra remplacer `<domaine-public-DAVAR>` par le domaine HTTPS réellement
publié avant de copier le lien dans la page de vente. Tant que la formation n'est
pas publiée avec au moins une leçon sur la base ciblée, ce lien doit rester fermé.

## 4. Configuration privée FedaPay

Ne jamais mettre une valeur réelle dans Git, dans une URL ou dans un composant
client. Poser les bindings/secrets hors dépôt :

```text
FEDAPAY_ENVIRONMENT=sandbox
FEDAPAY_API_KEY=...
FEDAPAY_PUBLIC_KEY=...
FEDAPAY_WEBHOOK_SECRET=...
```

En Cloudflare, ces quatre valeurs sont déclarées dans les bindings/secrets
serveur (ou dans l'environnement d'exécution local de recette). La clé publique
est envoyée uniquement à Checkout.js après que la voie a été activée ; la clé API
et le secret webhook restent côté serveur. L'Espace Direction n'accepte aucun de
ces secrets : il affiche seulement leur présence et permet d'activer la voie.

La voie reste fermée tant que les éléments suivants ne sont pas tous réunis :

- réglage Direction `paiement.fedapay.actif = 1` ;
- environnement valide (`sandbox` ou `live`) ;
- clé API, clé publique et secret webhook disponibles ;
- migrations 035 (paiement), 036 (limite appareils) et 037 (affectations staff) appliquées sur la base ciblée.

## 5. Migration et base

La migration `turso/migrations/035_fedapay_checkout.sqlite.sql` :

- conserve les anciennes tables sous `payment_intents_legacy` et
  `payment_events_legacy` ;
- recrée les tables opérationnelles avec FedaPay et les coordonnées minimales
  de l'acheteur invité ;
- ne crée ni paiement, ni compte, ni inscription ;
- est décrite dans `scripts/staging-schema.mjs` avec empreinte SHA-256 et contrôle
  du nombre de DDL.

Ordre staging obligatoire : inventaire en lecture seule, revue du manifeste,
confirmation opérateur explicite, migration, puis nouvelle vérification de
l'idempotence. Ne pas appliquer `turso/schema.sql` historique.

## 6. Recette sandbox obligatoire

À faire avec les bindings sandbox réels, sans secret dans le dépôt :

1. Vérifier `npm run recette:services` : les trois clés FedaPay et le mode sont
   nommés sans que leurs valeurs soient affichées.
2. Vérifier dans Direction que les trois indicateurs sont « en place » et que les
   champs secrets restent vides dans le navigateur.
3. Faire un achat **guest** sur `/achat/<id>` ; vérifier l'intention serveur et
   le montant relu depuis le catalogue.
4. Vérifier que le callback seul laisse l'accès en attente si le fournisseur ne
   confirme pas.
5. Livrer le webhook FedaPay signé ; vérifier la relecture serveur, le reçu,
   l'inscription et le lien d'activation e-mail.
6. Rejouer exactement le même webhook : aucune deuxième inscription, aucun
   deuxième reçu et aucune double notification.
7. Tester un montant, une devise, une référence, une signature et une formation
   incorrects : aucun accès ne doit être créé.
8. Répéter avec un compte connecté, puis vérifier l'écran Direction **Ventes** :
   fournisseur FedaPay, preuve serveur, compte identifié et attribution.
9. Contrôler la chaîne Apps Script séparément avant de permettre l'inscription
   réelle hors développement.

Après cette recette seulement, décider avec le propriétaire si l'environnement
peut passer de `sandbox` à `live`.

## 7. Sécurité et limites assumées

- Les routes sensibles vérifient l'origine, le corps borné, le honeypot/Turnstile
  selon la configuration et les limites de débit ; les webhooks FedaPay sont aussi
  bornés avant la vérification de signature.
- Les secrets de paiement sont exclus des réponses de réglages et des props
  client.
- Les pages privées et les réponses personnalisées sont `no-store` ; les médias
  R2 restent protégés par des URLs courtes et signées.
- La protection de bord est locale à l'instance Worker : elle ne remplace ni un
  WAF ni une limite distribuée.
- Cloudflare Access, s'il est posé, concerne le périmètre staff et ne doit jamais
  bloquer les étudiants.

## 8. Chariow historique et modules inactifs

Les anciennes livraisons Chariow, leurs reçus et leurs identifiants restent
lisibles pour l'historique et le rapprochement. Ils ne sont pas nécessaires à une
nouvelle page `/achat/<id>`. Les handlers et mappings historiques doivent rester
fermés par défaut et ne doivent pas être activés en parallèle de FedaPay sans une
nouvelle revue, une migration et une recette dédiées.

Les modules Flutterwave, MoneyFusion et CinetPay sont également archivés/inertes.
La présence de leur code ou de colonnes historiques n'est pas une preuve de
branchement marchand.

## 9. Déploiement : conditions de sortie

Depuis `davar-app`, la publication commandée passe par le script qui prépare le
fichier temporaire de secrets et le supprime après l'envoi :

```powershell
.\scripts\DEPLOYER.ps1 -Etape Deploiement
```

Ce script refait le dry-run puis publie uniquement si les contrôles Turnstile,
Turso et les secrets locaux requis sont présents. Ne pas utiliser un `npx cf
deploy` nu pour créer le Worker : les secrets déclarés doivent accompagner la
première publication.

Ne pas annoncer le lancement avant de disposer de toutes les preuves suivantes :

- staging distinct de la production et hôte Turso attendu vérifié ;
- migrations 035, 036 et 037 reçues et idempotentes ;
- e-mail Apps Script opérationnel ;
- transaction FedaPay sandbox complète, webhook signé et rejeu validés ;
- secrets posés uniquement dans les bindings privés ;
- build et recette de services réussis sur la cible ;
- procédure de retour arrière et journal Direction vérifiés ;
- protection Cloudflare revue, sans exposer l'interface Direction aux étudiants.

Le déploiement et le passage en `live` sont des opérations séparées. Tant que
l'une de ces cases manque, l'état correct est **prêt en code, fermé en paiement
réel**.

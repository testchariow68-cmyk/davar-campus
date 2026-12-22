# DAVAR Campus — état réel du lancement

**Référence : 6 octobre 2026 · branche active : `arena/1b4e317d-davar-campus`**

## Décision actuelle

Pour le lancement du campus global, le Worker de production porte le nom public neutre **`campus-davar`**. Tant qu'aucun domaine personnalisé n'est acheté, son adresse prendra la forme `https://campus-davar.<sous-domaine>.workers.dev` ; le suffixe du compte Cloudflare actuel ne doit jamais devenir la marque de la plateforme. Une future adresse `campus.<domaine>` remplacera cette URL sans migration de données, avec mise à jour de `DAVAR_PUBLIC_ORIGIN` et du webhook FedaPay. Un nouveau compte Cloudflare ne doit pas être créé uniquement pour obtenir un suffixe différent.

La voie de vente retenue est **FedaPay via `/achat/<identifiant>`**. Une formation
publiée est vendue par DAVAR : son identifiant, son contenu, son prix et sa devise
sont relus côté serveur. Checkout.js ouvre le paiement FedaPay, puis DAVAR
n'accorde l'accès qu'après relecture fournisseur et preuve de webhook signé.

Chariow reste une compatibilité historique pour les anciennes ventes et données.
Il n'est pas une dépendance de publication ou de nouvelle vente. Flutterwave,
MoneyFusion et CinetPay sont hors chemin actif et doivent rester archivés/inertes.

**Important : ce dépôt ne contient aucun secret réel. Aucun binding FedaPay sandbox,
aucune transaction réelle, aucune écriture Turso distante, aucune vérification Apps
Script réelle et aucun déploiement Cloudflare n'ont été exécutés dans cette session.**

## État par domaine

| Domaine | État local | Limite avant lancement |
|---|---|---|
| Authentification Turso, session, e-mail | ✅ code et tests locaux | valider le relais Apps Script réel |
| Catalogue et contenu | ✅ publication conditionnée à au moins une leçon | charger/revoir le catalogue de staging |
| Page publique `/achat/<id>` | ✅ code et build | vérifier avec une formation réelle publiée |
| Checkout FedaPay | ✅ code local, aucun moyen de paiement filtré par DAVAR | bindings sandbox et transaction contrôlée |
| Webhook FedaPay signé | ✅ signature, relecture et idempotence locales | événement réel et rejeu sur staging |
| Attribution guest/connecté | ✅ tests locaux | e-mail d'activation et base hébergée |
| Journal Direction des ventes | ✅ fournisseur, preuve serveur, compte, attribution | vérifier les lignes après un achat sandbox |
| Chariow historique | ✅ lecture/compatibilité conservée | ne pas réactiver sans revue dédiée |
| Limitation appareils | ✅ deux appareils actifs par compte, mot de passe et empreinte confondus ; révocation explicite d’un ancien appareil | migrations 036–037 à appliquer sur la base hébergée |
| Turso staging/production | ⛔ non touché | inventaire, migrations 035–037, contrôle distant |
| Cloudflare Workers | ⛔ non déployé | bindings, build cible et protection d'origine |

## Flux probant attendu

```text
page externe
  → /achat/<id>
  → prix/formation relus par DAVAR
  → payment_intents (pending)
  → transaction FedaPay
  → Checkout.js
  → relecture serveur FedaPay
  → webhook signé
  → payment_events + verified_purchases
  → compte identifié/créé
  → enrollments idempotent
  → lien d'activation si nécessaire
```

Le retour navigateur n'est jamais la preuve. Le même événement doit pouvoir être
rejoué sans créer un deuxième accès.

## Schéma et protections

- La migration 035 conserve `payment_intents_legacy` et
  `payment_events_legacy`, puis crée les tables opérationnelles compatibles avec
  FedaPay et les acheteurs invités.
- Le manifeste staging décrit **37 migrations** et **65 tables** ; la migration
  036 ajoute l'empreinte d'appareil aux sessions sans créer de table ni supprimer
  les sessions historiques, et la migration 037 ajoute les affectations nominatives
  du staff sans supprimer de données existantes.
- Les secrets FedaPay ne ressortent jamais dans les réglages envoyés au client.
  La voie exige le drapeau Direction, le mode, la clé API, la clé publique et le
  secret de webhook.
- Le webhook FedaPay lit le corps brut avec une limite de taille, vérifie
  `t=…,s=…`, relit la transaction et refuse tout écart de montant/devise/référence.
- Les routes sensibles bénéficient des contrôles d'origine, Turnstile/honeypot,
  limites de débit et en-têtes de confidentialité déjà présents sur la branche.
- La limite de bord est locale à une instance Worker ; elle complète mais ne
  remplace pas le WAF et les limites du fournisseur.

## Validation exécutée

Depuis `davar-app` :

- `npm test` : **316/316** ;
- `npm run test:sql` : **25/25** ;
- `npm run typecheck` : réussi ;
- `npm run build` : réussi ;
- `npm run rehearsal:staging` : **37 migrations, 65 tables, idempotence** ;
- `git diff --check` : doit rester propre avant chaque commit.

Ces validations sont locales. Elles ne prouvent pas la disponibilité d'un compte
marchand, la réception d'un webhook sur Internet, l'envoi Apps Script, la
migration d'une base Turso hébergée ou le comportement à chaud d'un Worker.

## Prochaine séquence autorisée

1. Préparer une base staging distincte et réaliser l'inventaire strictement en
   lecture seule.
2. Appliquer/rejouer les migrations 035, 036 et 037 avec confirmation opérateur et
   conserver les reçus de schéma.
3. Poser hors dépôt `FEDAPAY_ENVIRONMENT=sandbox`,
   `FEDAPAY_API_KEY`, `FEDAPAY_PUBLIC_KEY` et `FEDAPAY_WEBHOOK_SECRET`.
4. Déclarer `/api/fedapay/webhook`, faire les scénarios guest et connecté, puis
   rejouer le webhook et tester les écarts.
5. Vérifier Apps Script et les e-mails d'activation.
6. Déployer sous protection Cloudflare, contrôler les logs et seulement ensuite
   décider du passage FedaPay `live`.

Aucune étape ne doit demander un secret dans la conversation ou dans Git.

## Périmètre historique explicitement non opérationnel

Les fichiers Chariow/Pulse, Flutterwave, MoneyFusion et CinetPay qui restent dans
le dépôt servent à la lecture d'anciennes données, à la compatibilité ou à
l'inspection historique. Ils ne doivent pas être présentés comme des paiements
actifs et ne doivent pas être réactivés en parallèle de FedaPay sans décision,
migration et recette nouvelles.

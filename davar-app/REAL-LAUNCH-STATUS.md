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

**Important : ce dépôt ne contient aucun secret réel.** Le contrôle a maintenant
été repris depuis une archive Windows fraîche extraite dans un chemin court.
`npm ci --no-audit --no-fund` a réussi, l'import de `ws` est fonctionnel,
`npm run typecheck` a terminé avec le code 0 et `npm test` a terminé avec le code
0 (**322 tests, 319 réussis, 3 ignorés, 0 échec**).

Le script contrôlé de schéma de production a confirmé les versions 1 à 36 déjà
présentes, puis appliqué `037_affectations_staff.sqlite.sql` (**v37, 2 DDL**).
La vérification finale comprend `staff_student_assignments` et **65 tables**.
Le reçu précise qu'aucune donnée de compte, étudiant, formation, paiement ou droit
n'a été écrite. Cette preuve établit v37 du schéma uniquement ; elle ne prouve ni
un déploiement Cloudflare ni une recette authentifiée.

L'authentification Cloudflare opérateur est désormais valide (`cf auth whoami`).
Le `dry-run` puis la commande de déploiement ont toutefois été arrêtés avant tout
upload par la garde de configuration : `DAVAR_PRODUCTION_DB_HOST` contenait encore
le texte de remplacement `<hôte de production non-staging>`. Aucun Worker n'a
été publié ou modifié par cette tentative. L'ancienne archive Windows était sans
dossier `.git`, sans Git disponible et sans migration 037 ; elle ne pouvait pas
servir à publier cette révision. Ne pas annoncer la production à jour.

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
| Limitation appareils | ✅ code local et migration 036 confirmée par le reçu Turso production ; deux appareils actifs par compte, sessions d’un même appareil regroupées, révocation explicite | recette authentifiée sur le Worker |
| Turso production | ✅ reçu opérateur réel : v1–v37 vérifiées, 65 tables dont `staff_student_assignments`, aucune donnée métier écrite | aucune écriture métier avant recette et sauvegarde/reprise vérifiées |
| Cloudflare Worker `campus-davar` | ⚠️ authentification opérateur valide ; aucun déploiement, le dry-run a été bloqué par une valeur de remplacement | corriger `DAVAR_PRODUCTION_DB_HOST`, refaire le dry-run puis publier et conserver la sortie réelle |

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
- Après authentification, `admin` et `staff` sont envoyés vers `/direction`,
  `student` vers `/campus` ; un rôle absent ou inconnu ne tombe plus par défaut
  sur le Campus, et les accès directs aux deux coquilles sont aussi gardés côté
  serveur.
- La limite de bord est locale à une instance Worker ; elle complète mais ne
  remplace pas le WAF et les limites du fournisseur.

## Validation exécutée

Depuis `davar-app` :

- `npm test` : **325/325** ;
- `npm run test:sql` : **25/25** ;
- `npm run typecheck` : réussi ;
- `npm run build` : réussi ;
- `npm run rehearsal:staging` : **37 migrations, 65 tables, idempotence** ;
- `git diff --check` : doit rester propre avant chaque commit.

Ces validations restent locales. Le reçu opérateur fourni ensuite prouve
l'alignement de la base de production jusqu'à v37, avec 65 tables et
`staff_student_assignments`, sans donnée métier. Aucune sortie réelle réussie de
`npx cf deploy` n'est enregistrée.

Lors de la première tentative Windows, `npm run typecheck` a réussi. `npm run
test:sql` n'a pas démarré car Python n'était pas disponible, et
`run-production-schema.ps1 -Apply` s'est arrêté à l'invite URL vide ; aucune
écriture Turso n'a donc été demandée par cette tentative. La reprise depuis
l'archive fraîche a ensuite installé les dépendances, validé `ws`, terminé le
typecheck et les tests, puis appliqué v37 avec confirmation manuelle exacte.
La preuve de schéma est désormais acquise. L'authentification Cloudflare est
validée, mais le premier `dry-run` s'est arrêté localement car l'hôte de
production n'avait pas été remplacé par sa valeur réelle ; aucun upload n'a eu
lieu. Il reste à corriger cet unique paramètre, refaire le prévol, déployer puis
réaliser la recette réelle.

## Prochaine séquence autorisée — production uniquement

1. Depuis le checkout Windows de cette branche, exécuter `git pull --ff-only
   origin arena/1b4e317d-davar-campus` puis vérifier la révision attendue avant
   toute opération distante.
2. **Étape Turso terminée selon le reçu opérateur :** v37 est appliquée,
   `staff_student_assignments` est présente et 65 tables sont vérifiées. Ne pas
   relancer une écriture de schéma ni utiliser un jeton de recette ; toute
   nouvelle opération distante doit être explicitement contrôlée et non
   destructive.
3. Depuis le dossier `davar-app` déjà courant, définir uniquement les variables
   non secrètes :
   `DAVAR_DEPLOY_TARGET=production`,
   `DAVAR_PRODUCTION_DB_HOST=davarcampus-davar-academie.aws-eu-west-1.turso.io`
   et `DAVAR_PUBLIC_ORIGIN=https://campus-davar.davaracademie.workers.dev`.
   Pour `DAVAR_PRODUCTION_DB_HOST`, utiliser l'hôte seul, **sans** `libsql://`,
   sans chevrons et sans texte de remplacement. Puis exécuter
   `npx cf auth whoami` et `npx cf deploy --dry-run`.
4. Après un compte Cloudflare authentifié et un dry-run réussi, exécuter
   `npx cf deploy` et conserver sa sortie réelle. `No authentication token found`
   bloque uniquement cette publication ; cela ne justifie aucune nouvelle écriture
   Turso.
5. Recetter publiquement : `admin` et `staff` vers `/direction`, `student` vers
   `/campus`, session persistante et révocable, périmètre staff vérifié, puis
   deux appareils acceptés, une troisième connexion refusée avec
   `device_limit_reached`, révocation d'un ancien appareil et nouvelle connexion
   acceptée.

Aucune étape ne doit demander un secret dans la conversation ou dans Git.

## Périmètre historique explicitement non opérationnel

Les fichiers Chariow/Pulse, Flutterwave, MoneyFusion et CinetPay qui restent dans
le dépôt servent à la lecture d'anciennes données, à la compatibilité ou à
l'inspection historique. Ils ne doivent pas être présentés comme des paiements
actifs et ne doivent pas être réactivés en parallèle de FedaPay sans décision,
migration et recette nouvelles.

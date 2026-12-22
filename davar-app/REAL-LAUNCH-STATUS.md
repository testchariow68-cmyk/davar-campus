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
0 (**325 tests réussis, 0 échec**).

Le script contrôlé de schéma de production a confirmé les versions 1 à 36 déjà
présentes, puis appliqué `037_affectations_staff.sqlite.sql` (**v37, 2 DDL**).
La vérification finale comprend `staff_student_assignments` et **65 tables**.
Le reçu précise qu'aucune donnée de compte, étudiant, formation, paiement ou droit
n'a été écrite. Cette preuve établit v37 du schéma uniquement ; elle ne prouve ni
un déploiement Cloudflare ni une recette authentifiée.

L'authentification Cloudflare opérateur est valide (`cf auth whoami`). Le 6 octobre
2026, le wrapper contrôlé a lu le `.env.local` de `davar-app`, reconnu 17 secrets,
validé Turnstile et terminé son dry-run sans upload. Il a ensuite publié réellement
le Worker `campus-davar` : 116 fichiers, 33 nouveaux assets envoyés, démarrage en
47 ms, URL `https://campus-davar.davaracademie.workers.dev`, version
`a77d4c6a-5f6a-46d3-b068-257cec1d27ef`. Le fichier temporaire de secrets a été
supprimé après l'envoi.

Le Worker porte bien `TURNSTILE_REQUIRED=true`, la clé publique Turnstile et
l'hôte autorisé `campus-davar.davaracademie.workers.dev`. La publication réelle
est donc prouvée. La recette de services n'est toutefois pas encore entièrement
verte : le dépôt R2 répond HTTP 400 et le contrôle GET du relais Apps Script ne
renvoie pas le marqueur attendu, même si son jeton est accepté. La signature R2
utilisait une valeur base64url alors que SigV4 exige un digest hexadécimal ; la
correction est maintenant dans cette branche et doit être republiée. Le paiement
FedaPay reste volontairement fermé, car ses trois bindings sont absents.
Ne pas annoncer la production prête avant la republication corrigée, le relais
Apps Script validé, FedaPay sandbox si l'ouverture commerciale est voulue, et la
recette authentifiée des rôles, sessions, périmètres et appareils.

## État par domaine

| Domaine | État local | Limite avant lancement |
|---|---|---|
| Authentification Turso, session, e-mail | ⚠️ Turso et jeton Apps Script acceptés ; son contrôle GET reste à corriger | republier le relais Apps Script courant et valider un e-mail d'essai contrôlé |
| Catalogue et contenu | ✅ publication conditionnée à au moins une leçon | vérifier avec une formation réelle publiée |
| Page publique `/achat/<id>` | ✅ Worker publié et build réel réussi | vérifier avec une formation réelle publiée |
| Stockage R2 | ⚠️ bindings présents, dépôt signé HTTP 400 | republier la correction SigV4 hexadécimale puis refaire l'aller-retour |
| Checkout FedaPay | ⏸️ fermé : les trois bindings sont absents | bindings sandbox et transaction contrôlée avant toute vente |
| Webhook FedaPay signé | ✅ code local, aucune transaction réelle | événement réel et rejeu sur sandbox |
| Attribution guest/connecté | ✅ tests locaux | e-mail d'activation et base hébergée |
| Journal Direction des ventes | ✅ fournisseur, preuve serveur, compte, attribution | vérifier les lignes après un achat sandbox |
| Chariow historique | ✅ lecture/compatibilité conservée | ne pas réactiver sans revue dédiée |
| Limitation appareils | ✅ code local et migration 036 confirmée par le reçu Turso production ; deux appareils actifs par compte, sessions d’un même appareil regroupées, révocation explicite | recette authentifiée sur le Worker |
| Turso production | ✅ reçu opérateur réel : v1–v37 vérifiées, 65 tables dont `staff_student_assignments`, aucune donnée métier écrite | aucune écriture métier avant sauvegarde/reprise vérifiées |
| Cloudflare Worker `campus-davar` | ✅ publication réelle version `a77d4c6a-5f6a-46d3-b068-257cec1d27ef`, Turnstile présent | republier la correction R2, puis recette authentifiée complète |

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

Ces validations restent locales. Le reçu opérateur prouve aussi l'alignement de
la base de production jusqu'à v37, avec 65 tables et `staff_student_assignments`,
sans donnée métier. La publication Cloudflare réelle est maintenant prouvée par
la version `a77d4c6a-5f6a-46d3-b068-257cec1d27ef`.

La recette opérateur du même jour a confirmé la base (65 tables, v37 et empreinte
identique), les trois secrets internes, les assistants et le jeton Apps Script.
Elle a trouvé deux défauts distants : l'aller-retour R2 échoue en HTTP 400 et le
GET de santé Apps Script ne renvoie pas le texte attendu. Le diagnostic du code a
identifié la cause R2 : la signature AWS SigV4 était encodée en base64url au lieu
d'hexadécimal ; le correctif est couvert par les tests et reste à déployer. Pour
Apps Script, le jeton est accepté mais le déploiement `/exec` doit être republié
avec `apps-script/Relais-E-mail.gs` courant puis contrôlé avec un e-mail d'essai.
FedaPay reste absent et donc fermé par conception.

## Prochaine séquence autorisée — après la publication

1. **Ne pas relancer le schéma Turso.** v37 est appliquée, `staff_student_assignments`
   est présente et 65 tables sont vérifiées. Toute nouvelle opération distante doit
   rester explicitement contrôlée et non destructive.
2. Récupérer cette correction sur le checkout Windows :
   `git pull --ff-only origin arena/1b4e317d-davar-campus`, puis relancer
   `.\scripts\DEPLOYER.ps1 -Etape Deploiement`. Le wrapper refera le dry-run et
   publiera la signature R2 corrigée ; il supprimera encore le fichier temporaire
   de secrets.
3. Dans le projet Google Apps Script, remplacer le code par
   `apps-script/Relais-E-mail.gs`, republier le déploiement comme **Application
   Web**, exécuter en tant que propriétaire et autoriser **Tout le monde**. Garder
   la même propriété `DAVAR_MAIL_SECRET` et la même URL `/exec` dans `.env.local`,
   puis relancer `npm run recette:services` sans `--email`. Quand le GET est vert,
   lancer un seul e-mail d'essai contrôlé avec une adresse choisie :
   `npm run recette:services -- --email votre-adresse@example.com`.
4. Refaire la recette R2. Elle doit accepter le dépôt signé, relire le contenu
   identique et laisser seulement la petite preuve `recette/preuve-…txt`, que le
   propriétaire peut supprimer après contrôle.
5. Effectuer la recette authentifiée du Worker : `admin` et `staff` vers
   `/direction`, `student` vers `/campus`, session persistante puis révocable,
   périmètre staff strict, séparation organisation/formation, puis deux appareils
   acceptés, troisième connexion refusée avec `device_limit_reached`, révocation
   d'un ancien appareil et nouvelle connexion acceptée.
6. FedaPay reste fermé tant que les trois bindings sandbox ne sont pas posés et
   qu'une transaction sandbox, un webhook signé et son rejeu idempotent ne sont
   pas prouvés. Aucun passage en `live` avant ces preuves.

Aucune étape ne doit demander un secret dans la conversation ou dans Git.

## Périmètre historique explicitement non opérationnel

Les fichiers Chariow/Pulse, Flutterwave, MoneyFusion et CinetPay qui restent dans
le dépôt servent à la lecture d'anciennes données, à la compatibilité ou à
l'inspection historique. Ils ne doivent pas être présentés comme des paiements
actifs et ne doivent pas être réactivés en parallèle de FedaPay sans décision,
migration et recette nouvelles.

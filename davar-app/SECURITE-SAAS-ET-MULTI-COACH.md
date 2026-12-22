# DAVAR — stratégie SaaS, sécurité et ouverture à plusieurs coachs

Mise à jour : 6 octobre 2026.

Ce document fixe la direction retenue pour faire évoluer DAVAR Campus en SaaS
sans casser l'application actuelle. Il sépare strictement :

1. les protections réellement actives aujourd'hui ;
2. le modèle multi-coachs à construire plus tard ;
3. les protections exigées avant d'ouvrir l'inscription des coachs ;
4. les mécanismes refusés parce qu'ils seraient improuvables, intrusifs ou
   incompatibles avec la stack actuelle.

Il ne constitue pas une preuve de sécurité absolue. Aucun système raisonnable ne
peut promettre qu'aucun compte ne sera jamais compromis. L'objectif est de rendre
l'attaque difficile, de limiter le rayon d'explosion d'une compromission, de
refuser par défaut et de détecter rapidement ce qui reste.

## Décision d'architecture

La future abstraction n'est pas « un utilisateur = un rôle coach ». La bonne
abstraction est :

```text
Davar Network — plateforme
│
├── Espace « Davar Académie » — compte propriétaire actuel
│   ├── formations
│   ├── groupes
│   └── élèves
│
├── Espace d'un coach A
│   ├── formations
│   ├── groupes
│   └── élèves
│
└── Espace d'un coach B
    ├── formations
    ├── groupes
    └── élèves
```

Un même compte peut appartenir à plusieurs espaces : élève dans l'espace A,
élève dans l'espace B, ou coach dans l'espace C. L'identité est globale ; les
droits, formations, groupes, notes et conversations sont toujours rattachés à
un espace.

Le propriétaire actuel conservera deux niveaux :

- `platform_owner` de DAVAR Network ;
- `owner` de l'espace initial « Davar Académie ».

Il ne faut pas transformer le rôle global actuel `admin` en rôle `coach`. Cela
créerait une autorisation globale, empêcherait un utilisateur d'avoir plusieurs
contextes et rendrait l'isolation entre coachs fragile.

## Modèle de données futur

Les tables envisagées sont :

```text
users
  Identité globale : e-mail, compte, sécurité

workspaces
  Espace de coach ou académie

workspace_members
  Relation user ↔ workspace, avec rôle et statut

workspace_invites
  Invitation à usage unique, liée à un espace et une adresse

trainings
  Formation avec workspace_id et created_by_user_id

cohorts
  Groupe ou promotion avec workspace_id

enrollments
  Élève inscrit à une formation dans un espace

coach_notes
  Notes privées d'un coach, toujours scellées par workspace_id

workspace_events
  Journal d'audit de l'espace
```

Les rôles d'espace seront distincts des rôles plateforme :

| Rôle | Périmètre |
|---|---|
| Propriétaire plateforme | Tous les espaces, opérations et assistance auditée |
| Propriétaire d'espace | Son espace, sa facturation et ses collaborateurs |
| Coach | Groupes et élèves qui lui sont attribués |
| Mentor / assistant | Capacités limitées sur des groupes attribués |
| Créateur de contenu | Formations autorisées |
| Support | Conversations qui lui sont affectées |
| Élève | Ses formations et sa progression |

Toute requête métier future devra être autorisée par :

```text
acteur + espace actif + appartenance + capacité + objet demandé
```

Un `workspace_id` envoyé par le navigateur ne sera jamais considéré comme une
preuve d'appartenance. Le serveur le résoudra depuis la session, l'URL et la
membership vérifiée.

## Innovation produit retenue

La différenciation défendable n'est pas un algorithme secret. C'est le modèle :

> un compte étudiant portable entre plusieurs coachs, avec des espaces privés
> strictement séparés et un portefeuille de progression contrôlé par l'élève.

Un étudiant pourra conserver ses certificats et badges à travers plusieurs
espaces, sans que le Coach A ne voie les notes privées, conversations ou
formations du Coach B.

Les collaborations futures pourront partager une formation, un groupe ou des
statistiques agrégées sans ouvrir les données privées.

## Menaces prises en compte

La plateforme doit résister à plus qu'un simple bot de connexion :

- attaques distribuées par plusieurs IP et plusieurs comptes ;
- vol de session ou de passkey ;
- spam d'invitations et d'e-mails ;
- export massif d'élèves ;
- abus d'un compte légitime ;
- fuite inter-espace ;
- rejeu ou fabrication de webhook ;
- prompt injection dans un cours, un PDF ou une question ;
- exfiltration de données par l'assistant IA ;
- fichiers trop gros ou flux chunked ;
- épuisement des quotas Turso, e-mail, IA ou stockage ;
- compromission d'un coach sans compromission de toute la plateforme ;
- altération du journal d'audit ;
- dépendance vulnérable ou déploiement vers la mauvaise base.

La sécurité par l'obscurité est explicitement refusée. Les contrôles doivent être
compréhensibles, testables, audités et capables de rester sûrs lorsque les
attaquants connaissent leur existence.

## Protections actuellement actives

Les protections de base déjà présentes sont décrites dans
[`PROTECTIONS-ACTIVEES.md`](PROTECTIONS-ACTIVEES.md). Elles comprennent notamment :

- sessions stockées sous forme de hash, cookie HttpOnly et SameSite ;
- vérification d'e-mail à usage unique ;
- PBKDF2 côté navigateur et vérificateur serveur ;
- rate limits auth, paiement, IA, staff et webhooks ;
- contrôle Origin obligatoire sur les mutations ;
- honeypot et Turnstile validé côté serveur ;
- quotas Turso, e-mails, transcription et assistant ;
- journal de défense `security_events` chaîné par hash ;
- rôles staff contrôlés côté serveur ;
- vérification de signature et de transaction des paiements ;
- URL R2 signées, courtes, sans cache et sans Referer ;
- migration contrôlée, additive et vérifiée par empreinte.

### Durcissements ajoutés pour le SaaS actuel

Ces protections ne nécessitent pas encore le modèle multi-espace :

- **Session à durée absolue** : la session reste glissante pour le confort, mais
  expire au plus tard après 90 jours. Une session volée ne peut donc pas être
  prolongée indéfiniment par une activité quotidienne.
- **Flux réellement bornés** : les corps JSON, webhooks, pièces de support et
  audio de transcription sont lus par flux avec une borne, y compris sans
  `Content-Length`. L'assistant utilise sa limite de 64 KiB.
- **Budgets par compte pour les opérations coûteuses** : en plus de la limite
  IP, un compte inscrit est limité à 20 questions d'assistant/minute, 10
  transcriptions/minute et 6 ouvertures de paiement/10 minutes.
- **Limites par adresse et par cible** : inscription et réinitialisation sont
  limitées à la fois par adresse d'origine et par e-mail haché. Cela réduit le
  contournement par rotation d'IP et le bombardement d'une victime.
- **Rate limit avant Cloudflare Access** : une rafale staff est coupée avant une
  éventuelle récupération de clés JWK Access.
- **Journal anti-bot échantillonné** : un refus reste toujours un refus, mais
  une même source/type/sujet ne peut pas remplir Turso sans limite. Au plus cinq
  événements par minute et par instance sont conservés pour cette combinaison.
- **Anti-indexation des espaces privés** : les routes privées portent
  `X-Robots-Tag: noindex, nofollow, noarchive` en plus de `private, no-store`.

Le rate limit mémoire edge demeure local à une instance Worker. Il ne remplace
pas un WAF, un rate limit Cloudflare global ou les budgets applicatifs en base.

## Règles de sécurité IA

Tout texte, document, cours ou message entrant est non fiable. L'assistant ne
recevra jamais un pouvoir implicite parce qu'un modèle a produit une réponse.

Règles obligatoires :

- recherche documentaire filtrée par espace, formation et droit de l'utilisateur ;
- aucun SQL, paiement, suppression ou export directement contrôlé par le modèle ;
- outils IA en liste blanche ;
- validation serveur indépendante du texte produit ;
- approbation humaine pour les actions à fort impact ;
- limites de taille, coût, durée et nombre d'appels ;
- extraction de fichiers isolée et sans navigation réseau arbitraire ;
- secrets et données personnelles exclus des prompts lorsque c'est possible ;
- journaux contenant des métadonnées minimales, jamais un mot de passe, jeton ou
  contenu sensible complet.

Un prompt système plus complexe ne remplace jamais ces contrôles serveur.

## Paiements et webhooks futurs

Le paiement d'un abonnement de coach et le paiement d'une formation par un élève
sont deux sujets distincts.

Avant tout paiement multi-coach, chaque événement devra contenir ou retrouver
côté serveur :

```text
workspace_id
training_id
student_id
provider_reference
amount
currency
```

Le montant, la devise, la formation, le marchand et l'espace seront vérifiés
côté serveur. Chaque webhook aura :

- signature vérifiée ;
- fenêtre anti-rejeu ;
- identifiant idempotent ;
- contre-vérification fournisseur ;
- attribution seulement après confirmation durable ;
- aucun secret dans Turso en clair ou dans le navigateur.

Le modèle de reversement coach devra être validé juridiquement et avec le
fournisseur de paiement avant toute activation.

## Avant l'ouverture des coachs

L'inscription publique des coachs restera fermée tant que ces conditions ne sont
pas réunies :

1. `workspaces` et `workspace_members` existent ;
2. toutes les lectures et écritures métier sont filtrées par espace ;
3. un test automatisé prouve qu'un coach A ne peut rien lire dans l'espace B ;
4. les invitations sont à usage unique, expirables et révocables ;
5. les propriétaires et coachs disposent d'une passkey ou d'une authentification
   renforcée ;
6. l'assistance plateforme est temporaire, visible et auditée ;
7. les exports et suppressions ont un périmètre et une confirmation ;
8. l'assistant IA ne peut pas franchir la frontière d'un espace ;
9. les sauvegardes et la restauration ont été répétées sur une recette ;
10. un audit externe ou une revue indépendante a examiné les flux privilégiés.

## Plan de migration sans perte

1. Créer le workspace initial « Davar Académie ».
2. Rattacher le compte propriétaire actuel comme `owner` et `platform_owner`.
3. Rattacher toutes les formations existantes à cet espace.
4. Rattacher chaque élève à l'espace sans recréer son compte.
5. Rattacher les inscriptions et progressions existantes.
6. Introduire les services serveur `requireWorkspaceMember` et
   `requireWorkspaceCapability`.
7. Migrer les pages Direction vers un espace actif, avec un mode plateforme
   réservé au propriétaire.
8. Ajouter les invitations et les groupes.
9. Tester deux espaces fictifs et les tentatives de traversée avant toute
   ouverture réelle.

Les migrations devront rester additives, revues par empreinte et exécutées
uniquement après recette privée et sauvegarde vérifiée.

## Ce qui reste volontairement non activé

- aucun espace multi-coach réel n'est encore ouvert ;
- aucun compte coach externe n'est créé ;
- aucun paiement multi-marchand ni reversement automatique ;
- Cloudflare Access reste limité au staff et désactivé lorsque ses bindings sont
  vides ;
- aucun WAF global ou Durable Object n'est déclaré par ce dépôt ;
- aucune rotation automatique de secrets n'est prétendue active ;
- aucune clé réelle, base Turso distante ou migration hébergée n'a été utilisée ;
- aucune promesse de protection inviolable n'est faite.

## Critères de mise en service

Avant d'appeler DAVAR un SaaS ouvert, il faudra pouvoir répondre « oui » à
chacune de ces questions :

```text
Un coach compromis peut-il lire un autre espace ?       Non
Un élève doit-il recréer son compte chez chaque coach ?  Non
Une invitation peut-elle être rejouée ?                 Non
L'IA peut-elle chercher hors de son espace ?             Non
Un webhook peut-il attribuer deux fois ?                Non
Un export peut-il dépasser l'espace actif ?             Non
Une session volée peut-elle vivre indéfiniment ?        Non
Une rafale peut-elle remplir Turso sans borne ?          Non
Peut-on révoquer rapidement un compte privilégié ?       Oui
Peut-on restaurer avant une opération destructive ?      Oui
```

Le présent document est la référence de conception pour la prochaine reprise du
chantier multi-coachs. Pour l'instant, le chantier actif reste le durcissement
de l'architecture mono-espace qui fonctionne déjà.

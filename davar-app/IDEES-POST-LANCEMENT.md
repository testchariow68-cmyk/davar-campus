# Idées post-lancement et décisions de périmètre

> Document évolutif : on y ajoute les idées intéressantes évoquées au fur et à mesure,
> afin de ne pas les confondre avec le socle indispensable du Campus.
>
> **Règle importante :** une idée inscrite ici n'est pas automatiquement une fonctionnalité
> à implémenter maintenant. Chaque entrée porte son statut propre. Ce document ne retire
> aucune fonctionnalité essentielle au lancement.

## Idées reportées après le déploiement

### 1. Appels audio/vidéo en direct

**Statut : reporté après le déploiement.**

Prévoir plus tard des appels audio/vidéo en direct dans ou depuis le Campus : séance,
visio ou rendez-vous entre l'étudiant et l'équipe. Cette idée peut être utile et brillante,
mais elle n'est pas nécessaire pour ouvrir le Campus aujourd'hui.

Elle est distincte :

- du bouton téléphonique qui ouvre le composeur de l'appareil ;
- d'un simple lien WhatsApp ;
- des discussions écrites du support.

Aucun fournisseur de salle, système de réservation ou intégration audio/vidéo ne doit être
présenté comme disponible tant qu'il n'a pas été décidé et testé de bout en bout.

### 2. Ajout ou autorisation d'un appareil par code QR

**Statut : retenu dans la version ouverte ; implémentation en cours.**

Le client voit simplement **« Appareils »**. Il ne voit jamais « appareil de confiance » :
ce vocabulaire décrit une règle interne et n'aide pas à comprendre l'action. Pour ajouter
un second appareil, il utilise **son premier appareil déjà connecté** pour afficher un QR
puis le scanne avec le nouvel appareil.

Règles figées :

- deux appareils enregistrés au maximum par compte ; jamais de troisième par cookie,
  User-Agent, PWA, fenêtre privée ou autre profil ;
- QR temporaire, opaque et à usage unique ;
- aucun QR générable ou affichable lorsque les deux emplacements sont occupés ;
- révocation/déconnexion de l'autre appareil uniquement dans l'inventaire « Appareils » ;
- après révocation, l'appareil restant peut générer un QR pour remplacer l'appareil retiré ;
- un échec Turnstile ou d'authentification ne crée rien et ne consomme pas de place.

## Socle livré — contrôles de mise en service

### Limiter un compte à deux appareils

**Statut : implémenté localement ; rattachement explicite par QR obligatoire.**

Le Campus ne prétend pas prouver le matériel physique. Il enregistre un identifiant opaque
et des métadonnées utiles : navigateur, système, date d'ajout, dernière activité et appareil
courant. Les migrations 036 et 038 restent historiques/additives ; la migration 039 porte
le défi QR temporaire et à usage unique. Aucun cookie, User-Agent ou fingerprint probabiliste
ne constitue une preuve matérielle ou un contournement du plafond.

## Journal d'ajout

- **6 octobre 2026 :** ajout des appels audio/vidéo en direct dans les fonctionnalités
  reportées.
- **6 octobre 2026 :** l'appairage QR devient le parcours obligatoire d'ajout du
  deuxième appareil dans la version ouverte ; le client voit « votre premier appareil
  déjà connecté », jamais « appareil de confiance ».
- **6 octobre 2026 :** confirmation que la limite stricte de deux appareils est une
  exigence immédiate et non une fonctionnalité reportée ; aucune troisième connexion
  implicite n'est admise.

## Fonctionnement de ce fichier

Pendant la revue du Campus, ajouter chaque nouvelle idée dans ce document avec :

1. son intitulé simple ;
2. son statut : **à faire maintenant**, **à confirmer**, **reporté** ou **abandonné** ;
3. la raison du classement ;
4. les contraintes produit à préserver.

Une idée reportée ne doit pas être supprimée : elle doit rester listée jusqu'à ce qu'une
décision explicite la fasse passer à « à faire maintenant » ou « abandonnée ».
tenant » ou « abandonnée ».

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

**Statut : à planifier après le déploiement, décision finale à confirmer.**

Idée évoquée : permettre à un étudiant de faire reconnaître un autre appareil en scannant
un code QR. Cette fonction est séparée de la règle immédiate de limitation du nombre
d'appareils : le QR devra rester soumis à cette limite et ne devra jamais permettre un
contournement.

Points à préciser au moment de l'implémentation :

- quel appareil génère le code et quelle est sa durée de validité ;
- comment l'étudiant révoque un appareil ;
- ce qui arrive lorsqu'il y a déjà deux appareils enregistrés ;
- comment empêcher la réutilisation ou la capture d'un QR ;
- si l'ajout par QR remplace un appareil existant ou exige d'abord sa révocation.

## À faire maintenant — ne pas reporter

### Limiter un compte à deux appareils

**Statut : exigence immédiate, dès maintenant.**

Le Campus doit limiter à **deux appareils maximum par compte**. Cette règle ne doit pas
être classée parmi les idées reportées.

La future fonction d'ajout par QR devra respecter cette limite : elle ne pourra pas créer
un troisième appareil actif. La politique exacte de remplacement/révocation sera définie
avec le parcours de gestion des appareils, mais le plafond de deux appareils s'applique
dès maintenant.

## Journal d'ajout

- **6 octobre 2026 :** ajout des appels audio/vidéo en direct dans les fonctionnalités
  reportées.
- **6 octobre 2026 :** ajout de l'idée d'autorisation d'un appareil par scan QR,
  probablement post-lancement, avec décision encore à confirmer.
- **6 octobre 2026 :** confirmation que la limite de deux appareils est une exigence
  immédiate et non une fonctionnalité reportée.

## Fonctionnement de ce fichier

Pendant la revue du Campus, ajouter chaque nouvelle idée dans ce document avec :

1. son intitulé simple ;
2. son statut : **à faire maintenant**, **à confirmer**, **reporté** ou **abandonné** ;
3. la raison du classement ;
4. les contraintes produit à préserver.

Une idée reportée ne doit pas être supprimée : elle doit rester listée jusqu'à ce qu'une
décision explicite la fasse passer à « à faire maintenant » ou « abandonnée ».

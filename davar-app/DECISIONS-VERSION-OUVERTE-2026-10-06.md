# DAVAR — décisions de la version ouverte

Date de référence : **6 octobre 2026**

Ce fichier est la trace durable des décisions produit arrêtées aujourd'hui. Il complète
`AUTH-APPAREILS.md` et doit rester versionné avec le code. Il ne contient aucun secret.
Une copie de référence est conservée dans [Google Drive](https://docs.google.com/document/d/1FDm4oMuYAZZRtOiNfUr08gOQJ2g2Kj4GIjqFfUubIcs/edit).

## Parcours d'ajout des appareils

- Après une authentification réussie, le premier appareil est enregistré.
- Le deuxième appareil est ajouté uniquement par un appairage QR lancé depuis le
  **premier appareil déjà connecté**.
- Deux appareils enregistrés maximum par compte : il n'existe jamais de troisième
  emplacement.
- Un navigateur, une PWA, une fenêtre privée, un autre profil ou un nouveau cookie ne
  devient pas automatiquement un nouvel appareil utilisable ; le QR est obligatoire.
- Le QR est temporaire, opaque et à usage unique. Il est autorisé par un appareil déjà
  enregistré et refusé côté serveur si les deux emplacements sont occupés.
- Lorsque deux appareils sont présents, aucun des deux ne peut générer ou afficher un QR
  d'ajout.
- La révocation/déconnexion de l'autre appareil est la manière normale de libérer un
  emplacement. L'appareil restant peut alors proposer un nouveau QR.
- Un échec Turnstile ou d'authentification ne crée aucun appareil et ne consomme aucun
  emplacement.

## Interface et vocabulaire

- L'inventaire visible s'appelle **« Appareils »**, jamais « Sessions ».
- Le bouton global **« Se déconnecter »** reste disponible sur l'appareil courant.
- Dans l'inventaire, **« Révoquer l’accès »** est proposé uniquement sur l'autre appareil ;
  il le révoque et libère sa place.
- L'appareil courant est clairement marqué et présente son nom descriptif, son navigateur,
  son système, sa date d'ajout et sa dernière activité.
- Ne jamais dire au client **« appareil de confiance »** ou **« appareils de confiance »**.
  Préférer des formulations compréhensibles :
  - « votre premier appareil déjà connecté » pour le parcours QR ;
  - « cet appareil » pour l'appareil en cours d'ajout ;
  - « l'autre appareil » pour l'appareil révocable ;
  - « Appareils » pour l'inventaire.

## Ce que le serveur sait réellement

L'identification repose sur un enregistrement opaque et des métadonnées descriptives
(navigateur, OS, date d'ajout, dernière activité, contexte courant). Ces données servent
à reconnaître une connexion et ne prétendent pas prouver le matériel physique. Les termes
internes de sécurité et de session peuvent rester dans la mécanique serveur ; ils ne doivent
pas apparaître dans les libellés destinés aux clients.

## État du code au moment de cette note

La migration v39 porte le registre des défis QR à usage unique et `qrcode.react` est
installé pour l'interface. Le parcours QR, les contrôles serveur de capacité, la
révocation et les tests associés sont maintenant implémentés localement. La publication
reste soumise aux recettes d’environnement habituelles ; aucune migration distante ni
déploiement n’est effectué par cette note.

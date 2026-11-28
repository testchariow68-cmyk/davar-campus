# Proposition — lecteurs du Campus

## Références examinées

La comparaison porte sur des lecteurs asiatiques et sur des projets américains/européens, avec un point séparé sur le rendu des documents Office :

- [**Inkwell / lecteur EPUB et audio Flutter**](https://github.com/tranthienhau/flutter-epub-audiobook-reader) : séparation nette entre la fiche du livre, le lecteur de texte, le sommaire et un mini-lecteur audio persistant ; reprise synchronisée et passage de la lecture à l’écoute.
- [**Shisho / lecteur audio iOS**](https://github.com/shishobooks/shisho/issues/916) : chapitre courant, liste de chapitres, barre de progression et reprise mémorisée ; les contrôles importants restent accessibles depuis l’écran de lecture.
- [**Litara / modèle “Gilt Folio”**](https://github.com/litara-app/litara/pull/92) : mini-lecteur réduit pendant la navigation, puis lecteur plein écran avec couverture, chapitres et commandes regroupées.
- [**Audiobook Player desktop**](https://github.com/izZziCOS/Audiobook-player) : bibliothèque lisible par cartes, progression globale, chapitre courant et tri « en cours d’abord, puis progression ».
- [**Lecteurs de documents en ligne**](https://online-reader.com/) : les approches PDF.js/locales privilégient la confidentialité et le contrôle ; les [visionneuses Office externes](https://wordpress.org/plugins/embed-office-viewer/) conservent mieux les mises en page DOCX/PPTX mais dépendent d’un service tiers et d’une URL accessible.

## Trois modèles possibles

### A — Lecture concentrée

- Une colonne de lecture claire, largeur maîtrisée.
- Barre supérieure : retour, titre, progression, réglages de lecture.
- Sommaire dans un panneau ouvrable ; page ou diapositive courante mise en évidence.
- Audio dans un bandeau bas réduit, développé au besoin.

**Forces :** très lisible sur téléphone, peu de distraction, bon point de départ pour PDF et texte normalisé.

**Limites :** moins spectaculaire pour un livre audio et moins pratique pour de longues listes de chapitres.

### B — Folio premium

- Grande couverture ou visuel de chapitre.
- Progression globale et chapitre courant immédiatement visibles.
- Liste de chapitres défilante dans un panneau dédié.
- Lecteur audio développé avec précédent, suivant, reprise et vitesse ; mini-lecteur quand la personne revient à la bibliothèque.

**Forces :** expérience chaleureuse et valorisante pour les audios, très bonne navigation par chapitre.

**Limites :** la couverture prend de la place sur mobile ; demande une vraie stratégie de lecteur persistant.

### C — Hybride Campus — recommandation

- **Livre :** lecture concentrée A, avec une barre de progression et un sommaire latéral/ouvrable.
- **PDF :** PDF.js avec page courante mémorisée.
- **DOCX/PPTX :** conversion serveur vers une représentation paginée sûre, ou rendu local dédié si la confidentialité et la fidélité sont validées ; jamais une simple promesse d’ouverture.
- **Audio :** fiche B, mais avec un lecteur persistant global réduit au bas de la coquille Campus.
- **Commun :** retour par navigation client, position enregistrée par ressource, chapitre courant annoncé, reprise automatique après retour et remontée de la carte dans « Tout » selon la progression.

**Pourquoi ce choix :** il conserve la clarté du prototype pour les livres, reprend les bons repères des lecteurs asiatiques pour le chapitre courant et la reprise, et garde le confort du mini-lecteur des références américaines/européennes sans imposer une couverture géante partout.

## Décisions à valider avant l’implémentation finale

1. **Choix du modèle :** A, B ou C (recommandé).
2. **DOCX/PPTX :** conversion serveur contrôlée vers des pages, ou rendu local spécialisé ; une visionneuse Google/Microsoft externe ne devrait être retenue qu’après validation de la confidentialité et de la disponibilité des fichiers.
3. **Lecteur audio persistant :** mini-lecteur au bas de toute la coquille Campus, avec ouverture vers la page audio complète.
4. **Reprise :** page PDF/document, diapositive, ou seconde audio enregistrée immédiatement et synchronisée à chaque geste significatif.

Aucun lecteur final supplémentaire ne doit être figé avant cette validation. Les routes détaillées existantes restent disponibles pendant la proposition ; la nouvelle Bibliothèque, elle, est déjà une page unique avec ses filtres internes.

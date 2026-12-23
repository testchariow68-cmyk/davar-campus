# Sessions, navigateurs et appareils

Ce document fixe le comportement de la version actuelle avant toute évolution de la limite d'appareils.

## Décision de sécurité

La plateforme ne prétend pas reconnaître un matériel physique à partir d'une page Web. Un cookie, un User-Agent ou une empreinte probabiliste identifie au mieux un **contexte de navigation**. Ils peuvent changer, être supprimés ou être falsifiés. Ils ne remplacent ni le mot de passe ni une passkey WebAuthn.

La version actuelle ne bloque donc pas une connexion avec une règle arbitraire « deux appareils ». Les sessions actives peuvent être révoquées côté serveur. Une future limite devra compter des contextes documentés et proposer la révocation, jamais affirmer qu'elle a prouvé l'identité d'un téléphone ou d'un ordinateur.

Compatibilité de schéma : v36 et v37 sont des reçus historiques déjà observés en
production ; v38 ajoute les libellés descriptifs de session. Le manifeste garde ces
versions dans leur ordre et leur empreinte afin qu'une recette ne tente pas de
réappliquer ou de remplacer v36/v37.

## Règles retenues

| Situation | Comportement attendu |
| --- | --- |
| Même appareil, même navigateur et même profil | Un seul contexte de navigateur. La conservation du cookie permet de le reconnaître tant qu'il n'est pas supprimé. |
| Même matériel, autre navigateur | Contexte distinct. Le Web ne fournit pas de preuve fiable permettant de le fusionner automatiquement avec le premier. Il ne doit pas être présenté comme un nouvel appareil physique certain. |
| Profil privé, profil invité ou profil professionnel | Contexte distinct, avec ses propres cookies et son propre stockage. |
| PWA installée | Contexte de stockage généralement séparé de l'onglet du navigateur. Une PWA peut donc avoir une session différente. |
| Cookies supprimés, blocage des cookies ou données du site effacées | Le contexte ne peut plus être reconnu. Une nouvelle session est possible après authentification. |
| Déconnexion | La session serveur courante est révoquée et le cookie de session est supprimé. Les autres sessions restent ouvertes jusqu'à leur révocation ou leur expiration. |
| Désinstallation de la PWA ou du navigateur | La copie locale du cookie peut disparaître, mais une session serveur déjà créée ne doit pas être considérée comme révoquée par cette seule désinstallation. Utiliser la déconnexion ou la révocation des sessions. |
| Inactivité de 30 minutes | La session serveur doit expirer. Une nouvelle connexion est alors nécessaire. Une activité authentifiée normale renouvelle la session selon la politique du serveur. |
| Passkey | La plateforme conserve une clé publique et vérifie un défi WebAuthn. La biométrie reste dans l'authenticator. Une passkey est une preuve plus forte qu'un nom d'appareil affiché. |

Les noms affichés doivent rester utiles et honnêtes, par exemple « Edge sur Windows », « Safari sur iOS » ou « Chrome sur Android ». Le modèle commercial du téléphone ne doit être affiché que s'il est réellement fourni par le navigateur et ne doit pas être promis comme une identification matérielle fiable.

## Turnstile et sessions

Un jeton Turnstile est envoyé au serveur pour une seule action. Il est vérifié auprès de Cloudflare, expire après cinq minutes et ne doit pas être réutilisé. Une réponse d'erreur de l'action, notamment une ancienne réponse `device_limit_reached`, ne doit pas provoquer automatiquement un nouveau widget. Le contrôle reste visuellement terminé pour la tentative en cours. Une nouvelle tentative distincte peut demander explicitement un nouveau jeton.

Cette règle ne contourne jamais la vérification serveur. Un jeton absent, expiré, déjà utilisé ou refusé ferme l'action.

## Diagnostic du domaine dans Edge

Le domaine actuellement retenu par le déploiement doit être copié depuis la sortie de `DEPLOYER.ps1`. Le nom `davar-campus-production-2026.davaracademie.workers.dev` produit par la configuration actuelle n'est pas interchangeable avec une ancienne adresse telle que `campus-davar.davaracademie.workers.dev`. Ouvrir l'ancien hôte peut donc conduire à une erreur DNS, à une ancienne version ou à une protection Cloudflare différente.

Procédure sans secret, dans cet ordre :

1. Copier l'URL exacte affichée après `.\scripts\DEPLOYER.ps1 -Etape Deploiement` et la coller dans Edge, sans espace final.
2. Dans Edge, tester une fenêtre InPrivate. Si l'URL fonctionne ainsi, supprimer uniquement les données du site de cet hôte et vérifier les extensions, le proxy et le DNS sécurisé.
3. Vérifier que l'adresse commence par `https://`, que le certificat est valide et que l'horloge Windows est correcte. Ne pas accepter un avertissement de certificat.
4. Si Edge affiche `DNS_PROBE_FINISHED_NXDOMAIN` ou une page de domaine introuvable, comparer l'hôte copié avec la sortie du déploiement et tester le DNS de Windows. Ce n'est pas un problème de cookie DAVAR.
5. Si la page s'ouvre mais que Turnstile reste vide, autoriser temporairement `challenges.cloudflare.com`, désactiver le blocage strict des traceurs pour ce site et vérifier qu'une extension de filtrage ne bloque pas les frames. Ne jamais désactiver la validation serveur.
6. Si l'accueil s'ouvre mais qu'une action POST répond `403` ou `503`, contrôler l'origine publique, les bindings et les noms d'hôte Turnstile dans la recette. Un navigateur ne doit pas être corrigé par un secret placé côté client.
7. Comparer le résultat dans Edge normal, Edge InPrivate et un autre navigateur. Le résultat doit être noté avec le code d'erreur, l'URL exacte et l'heure, sans copier de cookie ni de secret.

La production ne peut pas être déclarée prête sur la seule ouverture de l'URL : la recette authentifiée, les bindings, le relais Apps Script et R2 doivent également être verts.

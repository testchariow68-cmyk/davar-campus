# Appareils, navigateurs et contextes de connexion

Ce document fixe le comportement de la version ouverte du Campus et la formulation
visible par les utilisateurs. Le serveur peut conserver le terme technique
« session », mais l'interface et les textes d'aide parlent d'**Appareils**.

## Décision de sécurité

La plateforme ne prétend pas reconnaître un matériel physique à partir d'une page Web. Un cookie, un User-Agent ou une empreinte probabiliste identifie au mieux un **contexte de navigation**. Ils peuvent changer, être supprimés ou être falsifiés. Le registre associe donc un identifiant opaque à des métadonnées utiles (navigateur, système, date d'ajout et dernière activité), sans prétendre prouver le téléphone ou l'ordinateur.

La règle métier est stricte : **deux appareils enregistrés au maximum par compte**.
Le premier est créé après une authentification réussie. Le second est ajouté
uniquement par un appairage QR autorisé par un appareil déjà connecté. Le flux
habituel affiche le QR sur le premier appareil ; si l’appareil à ajouter n’a
pas de caméra arrière, le premier appareil propose le lien public `/appairage`
à copier ou à partager (par exemple par WhatsApp ou e-mail). Le client ouvre ce
lien sur l’appareil à ajouter ; `/appairage` affiche alors le QR sur cet appareil
et le premier appareil déjà connecté le scanne puis confirme l’autorisation. Le
lien ne connecte personne : le scan reste obligatoire. Un nouveau cookie, un
autre navigateur, une PWA, une fenêtre
privée ou un autre profil ne crée jamais silencieusement un troisième appareil.

Le QR est temporaire, valable au plus 60 secondes et à usage unique. L’interface
n’affiche aucun compteur ; après expiration, elle conserve le QR avec une note et un
bouton « Actualiser le code QR ». Le serveur refuse sa création et son utilisation
lorsque les deux emplacements sont occupés. La révocation de l’autre appareil libère
son emplacement ; l’appareil restant peut alors générer un nouveau QR. Une
authentification ou une vérification Turnstile refusée ne crée aucun enregistrement
et ne consomme aucun emplacement. La source interroge le statut du défi et ferme
l’écran dès que le scan est consommé.

## Vocabulaire visible par l'utilisateur

Ne jamais afficher « appareil de confiance », « appareils de confiance » ou une
formulation qui demande à l'utilisateur d'identifier une notion interne de confiance.
Dire simplement **« Appareils »**, **« votre premier appareil déjà connecté »**,
**« cet appareil »** ou **« l'autre appareil »**. Le bouton global **« Se déconnecter »**
reste l'action de l'appareil courant. Dans l'inventaire, **« Révoquer l’accès »** est
proposé uniquement pour l'autre appareil afin de libérer son emplacement.

L'écran doit rendre l'appareil courant évident et montrer son nom descriptif, son
navigateur, son système, sa date d'ajout et sa dernière activité. Ces informations
servent à reconnaître une connexion ; elles ne sont pas une preuve d'identité
matérielle.

Compatibilité de schéma : v36 et v37 sont des reçus historiques déjà observés en
production ; v38 ajoute les libellés descriptifs de session ; v39 ajoute le registre
à usage unique des défis d'appairage. Le manifeste garde ces versions dans leur ordre
et leur empreinte afin qu'une recette ne tente pas de réappliquer ou de remplacer les
versions historiques.

## Règles retenues

| Situation | Comportement attendu |
| --- | --- |
| Première authentification réussie | Crée le premier appareil et son contexte serveur. |
| Nouvel appareil avec un seul emplacement occupé | L'ajout passe par le QR affiché sur le premier appareil déjà connecté. |
| Appareil sans caméra arrière | L’appareil à ajouter ouvre `/appairage` et affiche un QR temporaire ; le premier appareil déjà connecté le scanne, confirme, puis le nouvel appareil consomme ce défi à usage unique. |
| Deux appareils déjà enregistrés | Aucun des deux ne peut générer un QR d'ajout ; le serveur refuse aussi toute demande. |
| Autre navigateur, PWA, fenêtre privée ou profil | Nouveau contexte technique, mais ajout refusé sans QR ; jamais de troisième appareil implicite. |
| QR expiré, déjà utilisé ou altéré | Appairage refusé ; aucune session et aucun emplacement ne sont consommés. |
| Déconnexion globale | L'appareil courant est révoqué et son cookie de session est supprimé. |
| Révocation dans « Appareils » | Seul l'autre appareil peut être révoqué depuis cet inventaire ; son emplacement est libéré. |
| Turnstile ou authentification refusée | Aucun appareil n'est créé et aucun emplacement n'est consommé. |
| Plus aucun appareil accessible | « Mot de passe oublié » envoie un lien unique ; l'enregistrement du nouveau mot de passe ferme toutes les connexions, puis le prochain appareil devient le premier. |
| Inactivité de 30 minutes | Le contexte serveur expire. L'appareil pourra se reconnecter selon la règle du premier appareil ou du QR. |
| Passkey | La plateforme conserve une clé publique et vérifie un défi WebAuthn. La biométrie reste dans l'authenticator ; cela ne remplace pas le registre des appareils. |

Les noms affichés doivent rester utiles et honnêtes, par exemple « Edge sur Windows », « Safari sur iOS » ou « Chrome sur Android ». Le modèle commercial du téléphone ne doit être affiché que s'il est réellement fourni par le navigateur et ne doit pas être promis comme une identification matérielle fiable.

## Turnstile et sessions

Un jeton Turnstile est envoyé au serveur pour une seule action. Il est vérifié auprès de Cloudflare, expire après cinq minutes et ne doit pas être réutilisé. Une réponse d'erreur de l'action, notamment une ancienne réponse `device_limit_reached`, ne doit pas provoquer automatiquement un nouveau widget. Le contrôle reste visuellement terminé pour la tentative en cours. Une nouvelle tentative distincte peut demander explicitement un nouveau jeton.

Cette règle ne contourne jamais la vérification serveur. Un jeton absent, expiré, déjà utilisé ou refusé ferme l'action.

## Récupération du propriétaire ou d’un étudiant

Le lien « Mot de passe oublié » n’envoie jamais un mot de passe en clair. Il envoie un
lien unique valable une heure. Si le message arrive mais que le lien n’est jamais ouvert,
aucune écriture de mot de passe, aucune fermeture de session et aucune suppression de
donnée n’a lieu : le jeton expire simplement après une heure. La personne choisit
elle-même son nouveau mot de passe ; son enregistrement ferme toutes les connexions
existantes, libère les deux emplacements, et permet au prochain appareil de devenir le
premier appareil de connexion. En production,
la procédure dépend donc de la configuration effective du relais Google Apps Script,
qui doit être vérifiée par une recette d’envoi réelle.

## Incident `Error 1102 — Worker exceeded resource limits`

Le signalement `campus-davar`, Ray ID `a6fed182282bfff7`, apparaît après la
saisie des identifiants parce que la connexion réussie redirige immédiatement
vers `/campus` : l’erreur peut donc ressembler à un échec du mot de passe alors
qu’elle intervient dans le rendu du tableau de bord.

La cause retenue par l’audit du code est la passe d’assiduité exécutée à l’entrée
du campus. `passageEtudiant` appelait `lignesTraces` avec six lectures parallèles
sans filtre d’étudiant : le Worker relisait les leçons, lectures, devoirs,
questions, évaluations et sessions de tous les étudiants à chaque ouverture.
La réponse et le travail de regroupement par jour pouvaient dépasser les
ressources CPU/mémoire du Worker gratuit, surtout après la redirection suivant
la connexion. Ce n’est pas une suppression de données et ce n’est pas une
modification du KDF client.

Le correctif est ciblé et ne change ni les migrations, ni Turso, ni les secrets :
le passage du campus transmet maintenant l’identifiant de l’étudiant aux six
requêtes, et chaque requête renvoie au plus une ligne par étudiant et par jour
(UTC). Le moteur Direction conserve son calcul global séparé. Les tests de
passage, d’authentification, de plafond d’appareils et le build doivent être
verts avant toute publication ; la production doit ensuite être vérifiée avec
la même séquence `/connexion` → saisie → `/campus`.

## Diagnostic du domaine dans Edge

Le domaine actuellement retenu par le déploiement est `campus-davar.davaracademie.workers.dev`. Il doit être confirmé par la ligne `campus publie` de `DEPLOYER.ps1`. N'utilisez pas une ancienne adresse différente : elle peut conduire à une erreur DNS, à une ancienne version ou à une protection Cloudflare différente.

Procédure sans secret, dans cet ordre :

1. Copier l'URL exacte affichée après `.\scripts\DEPLOYER.ps1 -Etape Deploiement` et la coller dans Edge, sans espace final.
2. Dans Edge, tester une fenêtre InPrivate. Si l'URL fonctionne ainsi, supprimer uniquement les données du site de cet hôte et vérifier les extensions, le proxy et le DNS sécurisé.
3. Vérifier que l'adresse commence par `https://`, que le certificat est valide et que l'horloge Windows est correcte. Ne pas accepter un avertissement de certificat.
4. Si Edge affiche `DNS_PROBE_FINISHED_NXDOMAIN` ou une page de domaine introuvable, comparer l'hôte copié avec la sortie du déploiement et tester le DNS de Windows. Ce n'est pas un problème de cookie DAVAR.
5. Si la page s'ouvre mais que Turnstile reste vide, autoriser temporairement `challenges.cloudflare.com`, désactiver le blocage strict des traceurs pour ce site et vérifier qu'une extension de filtrage ne bloque pas les frames. Ne jamais désactiver la validation serveur.
6. Si l'accueil s'ouvre mais qu'une action POST répond `403` ou `503`, contrôler l'origine publique, les bindings et les noms d'hôte Turnstile dans la recette. Un navigateur ne doit pas être corrigé par un secret placé côté client.
7. Comparer le résultat dans Edge normal, Edge InPrivate et un autre navigateur. Le résultat doit être noté avec le code d'erreur, l'URL exacte et l'heure, sans copier de cookie ni de secret.

La production ne peut pas être déclarée prête sur la seule ouverture de l'URL : la recette authentifiée, les bindings, le relais Apps Script et R2 doivent également être verts.

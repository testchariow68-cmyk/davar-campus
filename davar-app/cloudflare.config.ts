import {bindings, defineConfig, defineWorker, triggers} from 'cf/config';

/**
 * Cible de déploiement — UN SEUL fichier, deux profils explicitement séparés.
 *
 *   (rien)                          → staging  (valeur sûre par défaut)
 *   DAVAR_DEPLOY_TARGET=staging     → Worker privé de recette, derrière Access
 *   DAVAR_DEPLOY_TARGET=production  → Worker PUBLIC du campus, sans Access
 *
 * Pourquoi une variable et pas deux fichiers : l'outil `cf` ne lit qu'un seul
 * `cloudflare.config.ts`. Deux fichiers imposeraient de renommer des fichiers à
 * la main — c'est exactement le genre de manipulation qui mélange un jour la
 * production et la recette. Ici, la cible doit être écrite noir sur blanc pour
 * la production, et toute valeur inconnue arrête le déploiement.
 */
const target = (process.env.DAVAR_DEPLOY_TARGET ?? 'staging').trim();
if (target !== 'staging' && target !== 'production')
  throw new Error(`DAVAR_DEPLOY_TARGET inconnu : « ${target} » (valeurs admises : staging, production)`);

const production = target === 'production';

/** Relais d'e-mail : `apps_script` (choix du propriétaire) ou `brevo`. */
const mailerKind = (process.env.DAVAR_MAILER ?? 'apps_script').trim();
if (mailerKind !== 'brevo' && mailerKind !== 'apps_script')
  throw new Error(`DAVAR_MAILER inconnu : « ${mailerKind} » (valeurs admises : apps_script, brevo)`);

const STAGING_HOST = 'davar-campus-staging-davar-academie.aws-eu-west-1.turso.io';
const productionHost = (process.env.DAVAR_PRODUCTION_DB_HOST ?? '').trim();
const STAGING_ORIGIN = 'https://davar-campus-next-staging-2026.davaracademie.workers.dev';
// Nom public neutre du campus : le suffixe `davaracademie.workers.dev` reste
// une adresse technique temporaire du compte Cloudflare, jamais la marque de
// la plateforme globale. Il sera remplace par un domaine personnalise plus tard.
const PRODUCTION_WORKER = 'campus-davar';

/**
 * Origine publique, OBLIGATOIRE en production : c'est elle qui construit les
 * liens de confirmation envoyés par e-mail (le projet refuse de fabriquer un
 * lien à partir d'une valeur fournie par le client). Sans elle, l'inscription
 * échouerait en 503 « origin_not_configured » — mieux vaut arrêter le
 * déploiement ici que découvrir cela devant un étudiant.
 */
const publicOrigin = (process.env.DAVAR_PUBLIC_ORIGIN ?? '').trim();
if (production && !/^https:\/\/[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i.test(publicOrigin))
  throw new Error(
    `DAVAR_PUBLIC_ORIGIN requise pour la production, au format https://hote (ex. https://${PRODUCTION_WORKER}.<votre-sous-domaine>.workers.dev).`
  );

if (target === 'production') {
  if (!productionHost)
    throw new Error(
      'DAVAR_PRODUCTION_DB_HOST absente : indiquez l’hôte de la base Turso de PRODUCTION (ex. davar-campus-<compte>.aws-eu-west-1.turso.io).'
    );
  if (/staging/i.test(productionHost))
    throw new Error(`DAVAR_PRODUCTION_DB_HOST ressemble à du staging : « ${productionHost} ». Déploiement refusé.`);
  if (productionHost === STAGING_HOST)
    throw new Error('La base staging ne peut pas être déployée en production. Déploiement refusé.');
}

export default defineConfig({
  worker: defineWorker({
    // Un Worker DISTINCT par environnement : la production ne peut pas écraser la recette.
    name: production ? PRODUCTION_WORKER : 'davar-campus-next-staging-2026',
    // Notre entrée : elle reprend le gestionnaire du cadre et y ajoute
    // `scheduled`, la fonction que Cloudflare appelle seule à l'heure dite.
    entrypoint: 'worker/entree.ts',
    // Le robot du dimanche : un passage toutes les quinze minutes. Il se
    // limite lui-même — la motivation ne part qu'une fois par semaine, et les
    // notifications par lots de quarante (un Worker gratuit tient cinquante
    // requêtes par passage). Un compte gratuit a droit à cinq déclencheurs.
    triggers: [triggers.scheduled({schedule: '*/15 * * * *'})],
    compatibilityDate: '2026-10-02',
    compatibilityFlags: ['nodejs_compat'],
    // URL gratuite *.workers.dev : le propriétaire n'a pas encore de domaine enregistré.
    workersDev: true,
    previewUrls: false,
    assets: {notFoundHandling: 'none'},
    env: {
      ASSETS: bindings.assets(),
      // Valeur non secrète et vérifiable : elle conditionne les refus de sécurité
      // (inscription sans e-mail, hôte Turso attendu, cookies sécurisés).
      APP_ENV: bindings.text(production ? 'production' : 'staging'),
      TURSO_EXPECTED_HOST: bindings.text(production ? productionHost : STAGING_HOST),
      // Dérivation côté client : le navigateur paie le coût CPU (PBKDF2 600 000
      // itérations) et le Worker ne fait qu'une vérification bon marché (~2,6 ms),
      // compatible avec les 10 ms de Cloudflare Workers Free. Aucun hébergement
      // supplémentaire, donc rien à louer.
      AUTH_KDF_MODE: bindings.text('client'),
      // Ces valeurs sont saisies dans le tableau de bord Cloudflare, jamais ici.
      // Une liaison déclarée est la seule façon dont le secret atteint le Worker :
      // un secret saisi mais NON déclaré ici reste inerte.
      TURSO_DATABASE_URL: bindings.secret(),
      TURSO_AUTH_TOKEN: bindings.secret(),
      AUTH_PARAMS_SECRET: bindings.secret(),
      AUTH_VERIFIER_PEPPER: bindings.secret(),
      APP_DIAGNOSTIC_TOKEN: bindings.secret(),
      // Origine publique : indispensable aux liens envoyés par e-mail.
      APP_PUBLIC_ORIGIN: bindings.text(production ? publicOrigin : STAGING_ORIGIN),
      // Protection anti-robot des entrées sensibles. En staging/production,
      // l'absence de ces deux clés ferme l'authentification plutôt que de la
      // laisser ouverte sans le contrôle retenu.
      TURNSTILE_REQUIRED: bindings.text('true'),
      TURNSTILE_SITE_KEY: bindings.text((process.env.DAVAR_TURNSTILE_SITE_KEY ?? process.env.TURNSTILE_SITE_KEY ?? '').trim()),
      TURNSTILE_SECRET_KEY: bindings.secret(),
      TURNSTILE_ALLOWED_HOSTNAMES: bindings.text((process.env.DAVAR_TURNSTILE_ALLOWED_HOSTNAMES ?? process.env.TURNSTILE_ALLOWED_HOSTNAMES ?? '').trim()),
      SECURITY_EVENT_PEPPER: bindings.secret(),
      // FedaPay : l'API et le secret de signature restent dans les bindings
      // Cloudflare. Le mode et la clé publique ne sont pas des valeurs du dépôt.
      // La voie reste fermée tant que le réglage Direction n'est pas activé.
      FEDAPAY_ENVIRONMENT: bindings.text((process.env.DAVAR_FEDAPAY_ENVIRONMENT ?? 'sandbox').trim() || 'sandbox'),
      FEDAPAY_API_KEY: bindings.secret(),
      FEDAPAY_PUBLIC_KEY: bindings.secret(),
      FEDAPAY_WEBHOOK_SECRET: bindings.secret(),
      // Rate limits mémoire avant Turso/fournisseur : aucun Durable Object,
      // aucune écriture de compteur. Les seuils sont des réglages non secrets.
      EDGE_AUTH_REQUESTS_PER_MINUTE: bindings.text((process.env.EDGE_AUTH_REQUESTS_PER_MINUTE ?? '60').trim() || '60'),
      EDGE_PAYMENT_REQUESTS_PER_MINUTE: bindings.text((process.env.EDGE_PAYMENT_REQUESTS_PER_MINUTE ?? '30').trim() || '30'),
      EDGE_AI_REQUESTS_PER_MINUTE: bindings.text((process.env.EDGE_AI_REQUESTS_PER_MINUTE ?? '20').trim() || '20'),
      EDGE_STAFF_REQUESTS_PER_MINUTE: bindings.text((process.env.EDGE_STAFF_REQUESTS_PER_MINUTE ?? '120').trim() || '120'),
      EDGE_WEBHOOK_REQUESTS_PER_MINUTE: bindings.text((process.env.EDGE_WEBHOOK_REQUESTS_PER_MINUTE ?? '30').trim() || '30'),
      // Optionnel : assertion Cloudflare Access sur le seul périmètre staff.
      // Valeurs vides = aucun Access applicatif requis ; les étudiants ne sont
      // jamais concernés. Si une seule valeur est posée, le proxy refuse fermé.
      CF_ACCESS_TEAM_DOMAIN: bindings.text((process.env.CF_ACCESS_TEAM_DOMAIN ?? '').trim()),
      CF_ACCESS_AUD: bindings.text((process.env.CF_ACCESS_AUD ?? '').trim()),
      // Coût de la vérification serveur, rendu explicite (défaut du code : 10 000).
      AUTH_VERIFIER_ITERATIONS: bindings.text('10000'),
      // Chariow : identifiants du Pulse et de la boutique. Sans eux, le webhook
      // ne peut PAS authentifier une livraison et refuse tout (comportement fermé
      // volontaire). À saisir avant d'activer CHARIOW_ENABLE_PULSE.
      CHARIOW_PULSE_ID: bindings.secret(),
      CHARIOW_STORE_ID: bindings.secret(),
      // Envoi des e-mails de confirmation. En production, l'inscription REFUSE
      // de créer un compte sans service d'e-mail : aucune fausse promesse.
      MAILER_KIND: bindings.text(mailerKind),
      // Chariow Pulse : à n'activer qu'après un essai signé réussi.
      CHARIOW_ENABLE_PULSE: bindings.text('false'),
      CHARIOW_PULSE_SECRET: bindings.secret(),
      CHARIOW_API_KEY: bindings.secret(),
      // Relais d'e-mail par Google Apps Script : le script prêt à coller est
      // dans apps-script/RelaisE-mail.gs. Sans ces deux valeurs, l'inscription
      // est refusée (503) — volontairement, plutôt que de créer un compte dont
      // l'adresse ne peut pas être confirmée.
      MAIL_APPS_SCRIPT_URL: bindings.secret(),
      MAIL_APPS_SCRIPT_TOKEN: bindings.secret(),
      // Assistant virtuel : les clés des moteurs gratuits. Elles vivent ICI, côté
      // serveur, et ne sont JAMAIS exposées au navigateur — une clé lisible depuis
      // une page serait copiable par n'importe quel étudiant. Une seule clé suffit
      // pour démarrer ; les autres deviennent des relais quand un quota est atteint.
      GROQ_API_KEY: bindings.secret(),
      GEMINI_API_KEY: bindings.secret(),
      // OpenRouter/DeepSeek reste fermé par défaut. Pour l'activer, la personne
      // responsable doit choisir explicitement DAVAR_ENABLE_OPENROUTER=true au
      // moment du déploiement et poser la clé correspondante.
      ASSISTANT_ENABLE_OPENROUTER: bindings.text(
        (process.env.DAVAR_ENABLE_OPENROUTER ?? 'false').trim().toLowerCase() === 'true' ? 'true' : 'false'
      ),
      OPENROUTER_API_KEY: bindings.secret(),
      HUGGINGFACE_API_KEY: bindings.secret(),
      // Facultatif : passerelle pour joindre Groq depuis un centre de données.
      // Groq REFUSE les appels venant d'un serveur (politique anti-fraude) : sans
      // passerelle, un Worker reçoit « Access denied. Please check your network
      // settings. » alors que la clé est valide. Laisser vide = API officielle
      // directe, ce qui convient tant que l'appel part d'une connexion résidentielle.
      // Renseigné, ce doit être l'adresse d'une passerelle, par exemple :
      //   https://gateway.ai.cloudflare.com/v1/<id-compte>/<id-passerelle>/groq
      // Ce n'est pas un secret (une adresse, pas une clé) : liaison en clair.
      GROQ_BASE_URL: bindings.text(''),
      // Moteur personnalisé : n'est utilisé que si les deux sont posés.
      ASSISTANT_CUSTOM_URL: bindings.secret(),
      ASSISTANT_CUSTOM_KEY: bindings.secret(),
      // Symboles des badges ajoutés : Gemini et Qwen restent des options côté
      // serveur. Seules les clés sont secrètes ; les modèles, l'URL et l'ordre
      // préféré sont des réglages explicites, déclarés pour qu'un Worker ne les
      // perde pas silencieusement. Aucune de ces valeurs ne part dans le bundle.
      GEMINI_BADGE_API_KEY: bindings.secret(),
      GEMINI_BADGE_MODEL: bindings.text((process.env.GEMINI_BADGE_MODEL ?? 'gemini-2.5-flash').trim() || 'gemini-2.5-flash'),
      QWEN_API_KEY: bindings.secret(),
      QWEN_API_URL: bindings.text((process.env.QWEN_API_URL ?? 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions').trim()),
      QWEN_BADGE_MODEL: bindings.text((process.env.QWEN_BADGE_MODEL ?? 'qwen-plus').trim() || 'qwen-plus'),
      BADGE_SYMBOL_PROVIDER: bindings.text((process.env.BADGE_SYMBOL_PROVIDER ?? 'auto').trim() || 'auto'),
      // Stockage des fichiers (livres, audios, documents) : Cloudflare R2, dans le
      // palier gratuit (10 Go). Ces quatre valeurs sont saisies dans le tableau de
      // bord, jamais ici. Tant qu'elles manquent, l'application DIT que le fichier
      // n'est pas encore déposé — elle ne fait jamais semblant de l'ouvrir.
      // Le secret ne quitte jamais le serveur : le navigateur ne reçoit qu'une
      // adresse signée, valable quelques minutes.
      R2_ACCOUNT_ID: bindings.secret(),
      R2_ACCESS_KEY_ID: bindings.secret(),
      R2_SECRET_ACCESS_KEY: bindings.secret(),
      R2_BUCKET: bindings.secret(),
    },
  }),
});

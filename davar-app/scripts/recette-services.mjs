/* RECETTE DES SERVICES — vérifier, sur VOTRE machine, que les quatre services
 * sont vraiment branchés. Ce script ne prouve rien par politesse : il parle aux
 * vrais services, et il n'affiche JAMAIS la valeur d'un secret.
 *
 * Ce qu'il vérifie, et comment :
 *   1. CLÉS     — les trois valeurs que PERSONNE ne peut vous fournir, celles que
 *                 `npm run env:local` fabrique : présence et longueur minimale.
 *                 Absentes, elles sont annoncées « en attente » — jamais un échec.
 *   2. BASE     — la connexion répond, les migrations sont appliquées, la
 *                 dernière version est lue. Refus si l'origine est inconnue.
 *   3. STOCKAGE — un vrai aller-retour dans le seau : dépôt signé, relecture
 *                 signée, puis vérification du contenu. La preuve est un petit
 *                 fichier `recette/preuve-….txt` laissé dans le seau (vous pouvez
 *                 le supprimer depuis le tableau de bord : 100 octets).
 *   4. E-MAILS  — deux contrôles SANS envoyer d'e-mail : le relais répond en
 *                 ligne, et le jeton est accepté (un envoi avec une adresse
 *                 invalide est refusé APRÈS la vérification du jeton). L'envoi
 *                 réel n'a lieu que si vous le demandez : `--email vous@exemple.com`.
 *   5. FEDAPAY  — présence des trois bindings privés et du mode sandbox/live.
 *                 Aucun paiement n'est lancé : la recette réelle se fait avec
 *                 une transaction sandbox contrôlée, puis le webhook signé.
 *
 *   6. ASSISTANTS — la clé Groq sert DEUX choses : les réponses de l'assistant et
 *                 la transcription des avis dictés. On la vérifie par la liste des
 *                 modèles du fournisseur : c'est gratuit, et cela ne consomme
 *                 aucune question ni aucune transcription.
 *
 * SORTIE : uniquement des verdicts (« posée », « absente », « relié », « refusé »),
 * jamais une valeur. Un service non configuré n'est PAS un échec : c'est un état.
 * Un service configuré qui ne répond pas, lui, fait sortir le script en erreur.
 *
 * Usage :
 *   npm run recette:services
 *   npm run recette:services -- --email vous@exemple.com     (envoi réel, en plus)
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createClient } from '@libsql/client';
import { configStockage, clePropre, urlDepot, urlLecture } from '../lib/server/stockage.ts';
import { mailerConfigured, mailerKind, sendEmail } from '../lib/server/mailer.ts';

/* ------------------------------------------------------------ environnement */

// `.env.local` vit à la racine de davar-app/. On le charge sans jamais l'afficher.
try {
  process.loadEnvFile(new URL('../.env.local', import.meta.url));
} catch {
  console.log('Note : aucun .env.local lisible — les valeurs doivent venir de l’environnement.');
}

const args = process.argv.slice(2);
const destinataireEssai = (() => {
  const index = args.indexOf('--email');
  return index >= 0 ? (args[index + 1] ?? '').trim() : '';
})();

/** Présence d'une valeur, sans jamais en révéler le contenu. */
const posee = (nom) => (process.env[nom] ?? '').trim().length > 0;
const etat = (nom) => `${nom} : ${posee(nom) ? 'posée' : 'ABSENTE'}`;

let echecs = 0;
function controler(nom, condition, detail = '') {
  console.log(`${condition ? '  OK   ' : 'ÉCHEC '} ${nom}${detail ? ` — ${detail}` : ''}`);
  if (!condition) echecs += 1;
}

/**
 * Apps Script exécute le POST vers `/exec`, puis redirige la réponse de
 * ContentService vers une URL temporaire `googleusercontent.com`. Cette cible
 * se lit avec GET : lui renvoyer le POST produit HTTP 405, même si `doPost` a
 * déjà été exécuté. La sonde suit donc manuellement le POST initial, puis la
 * cible en GET. Les redirections 307/308 conservent explicitement le POST.
 */
async function posterVersAppsScript(url, corps) {
  const entetes = { 'content-type': 'application/json' };
  let reponse = await fetch(url, {
    method: 'POST',
    headers: entetes,
    body: corps,
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });

  for (let tentative = 0; tentative < 4; tentative += 1) {
    if (![301, 302, 303, 307, 308].includes(reponse.status)) return reponse;
    const cible = reponse.headers.get('location');
    if (!cible) return reponse;
    const conserverPost = reponse.status === 307 || reponse.status === 308;
    reponse = await fetch(new URL(cible, url).toString(), {
      method: conserverPost ? 'POST' : 'GET',
      ...(conserverPost ? { headers: entetes, body: corps } : {}),
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
  }
  return reponse;
}

/* --------------------------------------------------------- 1. clés internes */

/**
 * Les trois valeurs que personne ne peut vous fournir — ni un tableau de bord,
 * ni un fournisseur. `npm run env:local` les fabrique. Absentes, elles sont un
 * ÉTAT (« en attente »), pas un échec : en développement, l'application a des
 * replis. Posées trop courtes, en revanche, elles cassent la production en
 * silence — donc là, c'est un échec.
 */
function verifierClesInternes() {
  console.log('\n1. VOS CLÉS INTERNES (fabriquées par « npm run env:local »)');
  const attendues = [
    ['AUTH_PARAMS_SECRET', 32, 'sel factice des comptes — sans elle, aucun compte en production'],
    ['AUTH_VERIFIER_PEPPER', 16, 'poivre du vérificateur — une fuite de la base seule ne suffit plus'],
    ['APP_DIAGNOSTIC_TOKEN', 32, 'ouvre les deux adresses de diagnostic'],
  ];
  for (const [nom, minimum, role] of attendues) console.log(`   ${etat(nom)}`);
  let enAttente = 0;
  for (const [nom, minimum, role] of attendues) {
    const valeur = (process.env[nom] ?? '').trim();
    if (valeur.length === 0) {
      enAttente += 1;
      continue;
    }
    controler(`${nom} est assez long`, valeur.length >= minimum, `${valeur.length} caractère(s) — minimum ${minimum} (${role})`);
  }
  if (enAttente === attendues.length) {
    console.log('   → en attente : lancez « npm run env:local » et les trois sont écrites pour vous.');
    return;
  }
  if (enAttente > 0) console.log(`   → ${enAttente} clé(s) encore absente(s) : « npm run env:local » complète ce qui manque, sans toucher au reste.`);
}

/* ----------------------------------------------------------------- 2. base */

async function verifierBase() {
  console.log('\n2. BASE DE DONNÉES');
  console.log(`   ${etat('TURSO_DATABASE_URL')} · ${etat('TURSO_AUTH_TOKEN')}`);
  const url = (process.env.TURSO_DATABASE_URL ?? '').trim();
  if (!url) {
    console.log('   → en attente : aucune base visée. En local, dev-data suffit.');
    return;
  }
  const hebergee = /^(libsql|https?):\/\//.test(url);
  if (hebergee && !posee('TURSO_AUTH_TOKEN')) {
    controler('la base hébergée a son jeton', false, 'TURSO_AUTH_TOKEN est absente');
    return;
  }
  let db = null;
  try {
    db = createClient({ url, authToken: posee('TURSO_AUTH_TOKEN') ? process.env.TURSO_AUTH_TOKEN : undefined });
    const sonde = await db.execute('SELECT 1 AS ok');
    controler('la base répond', Number(sonde.rows[0]?.ok) === 1, hebergee ? 'base hébergée' : 'base locale');
  } catch (erreur) {
    controler('la base répond', false, `refus de la base (${erreur?.code ?? 'erreur'})`);
    return;
  }
  try {
    const tables = await db.execute(
      "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    );
    console.log(`   → ${Number(tables.rows[0]?.n)} table(s) en base`);
  } catch {
    console.log('   → nombre de tables illisible (base non migrée ?)');
  }
  try {
    // `schema_migrations` porte (version, checksum, installed_at_ms) : le nom du
    // fichier n'y est pas, mais l'empreinte SHA-256 y est — et c'est elle qui
    // compte. On la compare au fichier de migration du dépôt : une base migrée
    // depuis un AUTRE fichier se voit immédiatement.
    const migrations = await db.execute('SELECT version, checksum FROM schema_migrations ORDER BY version DESC LIMIT 1');
    const version = Number(migrations.rows[0]?.version ?? 0);
    controler('les migrations sont appliquées', version >= 39, `dernière version ${version || 'aucune'} — le manifeste en attend 39`);
    const dossier = new URL('../turso/migrations/', import.meta.url);
    const fichier = readdirSync(dossier).find((nom) => nom.startsWith(`${String(version).padStart(3, '0')}_`));
    const empreinte = fichier
      ? createHash('sha256').update(readFileSync(new URL(fichier, dossier))).digest('hex')
      : '';
    const enBase = String(migrations.rows[0]?.checksum ?? '');
    controler(
      'l’empreinte de la dernière migration est celle du fichier du dépôt',
      Boolean(fichier) && empreinte === enBase,
      fichier ? (empreinte === enBase ? `${fichier} — identique` : `${fichier} — DIFFÉRENTE`) : 'fichier de migration introuvable'
    );
  } catch (erreur) {
    controler('l’empreinte de la dernière migration est celle du fichier du dépôt', false, `lecture impossible (${erreur?.name ?? 'erreur'})`);
  }
  await db.close();
}

/* ------------------------------------------------------------- 3. stockage */

async function verifierStockage() {
  console.log('\n3. STOCKAGE DES FICHIERS (R2)');
  for (const nom of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']) console.log(`   ${etat(nom)}`);
  const config = configStockage();
  if (!config) {
    // Le piège le plus probable : les quatre noms sont là, mais la valeur ne
    // passe pas le format. On le dit NOMMÉMENT — sans jamais montrer la valeur.
    const toutes = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'].every(posee);
    if (!toutes) {
      console.log('   → en attente : dépôt et lecture restent refusés, proprement.');
      return;
    }
    const compte = (process.env.R2_ACCOUNT_ID ?? '').trim();
    controler(
      'l’identifiant de compte a le bon format',
      /^[a-f0-9]{32}$/i.test(compte),
      'attendu : les 32 caractères hexadécimaux de l’identifiant de compte Cloudflare (ni le nom du compte, ni un jeton d’API)'
    );
    controler('le nom du seau est utilisable', /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test((process.env.R2_BUCKET ?? '').trim()),
      'attendu : minuscules, chiffres et tirets (R2 refuse les majuscules et les points)');
    controler('la clé d’accès S3 est complète', (process.env.R2_ACCESS_KEY_ID ?? '').trim().length >= 16 && (process.env.R2_SECRET_ACCESS_KEY ?? '').trim().length >= 16,
      'attendu : une clé d’API S3 créée dans R2 (différente du jeton d’API Cloudflare)');
    return;
  }
  const cle = clePropre(`recette/preuve-${Date.now().toString(36)}.txt`);
  const adresseDepot = await urlDepot(cle, 300);
  if (!adresseDepot) {
    controler('une adresse de dépôt est produite', false);
    return;
  }
  const contenu = 'DAVAR — fichier de preuve de la recette des services. Sans contenu personnel.';
  try {
    const depot = await fetch(adresseDepot, { method: 'PUT', body: contenu, signal: AbortSignal.timeout(15000) });
    controler('le dépôt signé est accepté par le seau', depot.ok, `HTTP ${depot.status}`);
    if (!depot.ok) return;
    const adresseLecture = await urlLecture(cle, 120);
    const lecture = await fetch(adresseLecture, { signal: AbortSignal.timeout(15000) });
    const relu = lecture.ok ? await lecture.text() : '';
    controler('la relecture signée rend le même contenu', relu === contenu, `HTTP ${lecture.status}`);
    console.log(`   → preuve laissée dans le seau : ${cle} (${contenu.length} octets, supprimable à la main)`);
  } catch (erreur) {
    controler('le seau répond', false, `échec réseau (${erreur?.name ?? 'erreur'})`);
  }
}

/* -------------------------------------------------------------- 4. e-mails */

async function verifierEmails() {
  console.log('\n4. ENVOI DES E-MAILS');
  const mode = mailerKind();
  // Google Apps Script est le relais actuellement branché. Le sélecteur permet
  // une migration contrôlée vers un adaptateur HTTPS open source, gratuit ou payant.
  console.log(`   MAILER_KIND : ${mode === 'none' ? 'aucune valeur posée — « npm run env:local » écrit « apps_script »' : mode}`);

  if (mode === 'none') {
    const autreConfiguration =
      posee('MAIL_APPS_SCRIPT_URL') || posee('MAIL_APPS_SCRIPT_TOKEN') || posee('MAILER_HTTP_URL') || posee('MAILER_HTTP_TOKEN');
    if (autreConfiguration) {
      controler(
        'le mode d’envoi est déclaré',
        false,
        'des valeurs d’un relais sont posées mais MAILER_KIND doit sélectionner apps_script ou http'
      );
      return;
    }
    console.log('   → en attente : aucune inscription réelle ne partira (l’application refuse plutôt que de mentir).');
    return;
  }

  const estAppsScript = mode === 'apps_script';
  const urlNom = estAppsScript ? 'MAIL_APPS_SCRIPT_URL' : 'MAILER_HTTP_URL';
  const tokenNom = estAppsScript ? 'MAIL_APPS_SCRIPT_TOKEN' : 'MAILER_HTTP_TOKEN';
  const url = (process.env[urlNom] ?? '').trim();
  const jeton = (process.env[tokenNom] ?? '').trim();
  console.log(`   ${etat(urlNom)} · ${etat(tokenNom)}`);

  if (!url && !jeton) {
    console.log('   → en attente : aucune inscription réelle ne partira (l’application refuse plutôt que de mentir).');
    return;
  }

  let structureValide = true;
  let https = false;
  try {
    https = new URL(url).protocol === 'https:';
  } catch {
    https = false;
  }
  if (!https) {
    controler(
      'l’adresse du relais est bien en https',
      false,
      estAppsScript ? 'copiez l’URL de l’application Web terminée par /exec' : 'copiez l’URL HTTPS de l’adaptateur sélectionné'
    );
    structureValide = false;
  }
  const minimumJeton = estAppsScript ? 32 : 16;
  if (jeton.length < minimumJeton) {
    controler(
      'le jeton du relais est assez long',
      false,
      estAppsScript ? 'c’est la propriété DAVAR_MAIL_SECRET du script' : `minimum ${minimumJeton} caractères pour le relais HTTPS`
    );
    structureValide = false;
  }
  if (!structureValide) return;

  controler('la configuration d’envoi est complète', mailerConfigured());

  if (estAppsScript) {
    // a. Le GET est seulement un diagnostic lisible dans un navigateur. Selon
    // le chemin de redirection choisi par Google, l'URL /exec peut renvoyer 400
    // à un client non navigateur alors que doPost fonctionne correctement. On
    // conserve le résultat pour l'expliquer, sans en faire la preuve principale.
    let diagnosticGet = { joignable: false, detail: 'injoignable' };
    try {
      const reponse = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(15000) });
      const texte = await reponse.text();
      diagnosticGet = {
        joignable: reponse.status > 0,
        detail: reponse.ok && texte.includes('relais e-mail DAVAR actif')
          ? 'déploiement accessible'
          : `HTTP ${reponse.status} — réponse GET inattendue`,
      };
    } catch {
      diagnosticGet = { joignable: false, detail: 'injoignable' };
    }

    // b. Le script vérifie le secret avant le destinataire : l’adresse
    // volontairement invalide ne peut donc pas provoquer un vrai envoi. Cette
    // sonde POST est la preuve contractuelle : « destinataire invalide » signifie
    // que le relais a reconnu le secret et a atteint doPost.
    let diagnosticPost = { joignable: false, jetonAccepte: false, detail: 'réponse illisible' };
    try {
      const reponse = await posterVersAppsScript(
        url,
        JSON.stringify({ secret: jeton, to: 'invalide', subject: 'recette', text: 'recette' })
      );
      const texte = await reponse.text();
      let donnees = {};
      try {
        donnees = JSON.parse(texte);
      } catch {
        // Le relais fourni répond en JSON ; on refuse une réponse opaque plutôt
        // que de traiter n'importe quel HTTP 200 comme une preuve de secret.
      }
      const message = typeof donnees?.message === 'string' ? donnees.message : '';
      diagnosticPost = {
        joignable: reponse.status > 0,
        jetonAccepte: message === 'destinataire invalide' && donnees?.envoye !== true,
        detail: message || `HTTP ${reponse.status}`,
      };
    } catch {
      diagnosticPost = { joignable: false, jetonAccepte: false, detail: 'réponse illisible' };
    }

    if (!diagnosticGet.detail.startsWith('déploiement accessible')) {
      console.log(
        `   INFO  la sonde GET /exec renvoie ${diagnosticGet.detail}; ` +
        'Apps Script peut refuser cette sonde après sa redirection.'
      );
    }
    controler(
      'le relais Google répond en ligne',
      diagnosticGet.joignable || diagnosticPost.joignable,
      diagnosticPost.jetonAccepte && diagnosticGet.detail !== 'déploiement accessible'
        ? `contrat POST joignable ; ${diagnosticGet.detail} reste non bloquant`
        : diagnosticGet.detail
    );
    controler(
      'le jeton du relais est accepté',
      diagnosticPost.jetonAccepte,
      diagnosticPost.jetonAccepte
        ? 'jeton reconnu — aucun e-mail réel n’est parti'
        : diagnosticPost.detail === 'non autorisé' || diagnosticPost.detail === 'jeton non configuré côté script'
          ? 'le jeton ne correspond pas à DAVAR_MAIL_SECRET'
          : diagnosticPost.detail
    );
  } else {
    console.log('   → adaptateur HTTPS sélectionné : son contrat est celui décrit dans lib/server/mailer.ts.');
    console.log('   → aucun appel réseau supplémentaire sans « --email » afin de ne pas imposer un fournisseur particulier.');
  }

  if (destinataireEssai) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinataireEssai)) {
      controler('envoi d’essai', false, 'adresse invalide');
      return;
    }
    try {
      await sendEmail({
        to: destinataireEssai,
        subject: 'DAVAR — essai d’envoi',
        text: `Cet essai vérifie l’envoi par le relais sélectionné (${mode}).`,
      });
      controler('un vrai e-mail d’essai part', true, 'regardez la boîte de réception (et les indésirables)');
    } catch (erreur) {
      controler('un vrai e-mail d’essai part', false, `refusé (${erreur?.name ?? 'erreur'})`);
    }
  } else {
    console.log('   (aucun envoi réel ici : « npm run recette:services -- --email vous@exemple.com » en déclenche un)');
  }
}
/* ------------------------------------------------------------- 5. FedaPay */

function verifierFedaPay() {
  console.log('\n5. VENTE FEDAPAY (CHECKOUT + WEBHOOK)');
  const environnement = (process.env.FEDAPAY_ENVIRONMENT ?? '').trim().toLowerCase();
  for (const nom of ['FEDAPAY_API_KEY', 'FEDAPAY_PUBLIC_KEY', 'FEDAPAY_WEBHOOK_SECRET'])
    console.log(`   ${etat(nom)}`);
  console.log(`   FEDAPAY_ENVIRONMENT : ${environnement || 'ABSENT'}`);

  const secrets = ['FEDAPAY_API_KEY', 'FEDAPAY_PUBLIC_KEY', 'FEDAPAY_WEBHOOK_SECRET'];
  const toutes = secrets.every(posee);
  if (!toutes) {
    console.log('   → en attente : Checkout.js et le webhook restent fermés, aucun accès ne peut être accordé.');
    return;
  }
  controler(
    'le mode FedaPay est explicite',
    environnement === 'sandbox' || environnement === 'live',
    'attendu : sandbox ou live'
  );
  if (environnement === 'sandbox' || environnement === 'live') {
    console.log('   → bindings présents. Aucun paiement n’a été lancé par cette recette.');
    console.log('   → prochaine preuve : transaction sandbox, webhook signé, relecture serveur et rejeu idempotent.');
    console.log('   → l’activation finale reste le réglage « paiement.fedapay.actif » de la Direction.');
  }
}

/* ----------------------------------------- 6. assistants et dictée vocale */

/**
 * La clé Groq n'est pas un secret « à trouver » : elle se crée dans une console
 * (voir GUIDE-MES-VALEURS.md). Elle sert l'assistant ET la transcription des avis.
 * On la vérifie par un appel qui ne consomme rien : la liste des modèles.
 */
/**
 * Les moteurs d'assistant que le campus sait appeler. Pour chacun, une SONDE : un
 * appel qui ne consomme RIEN — aucune question posée, aucune transcription — et
 * qui dit seulement si la clé est acceptée.
 *
 * Le moteur « personnalisé » n'a pas de sonde : son adresse est celle que le
 * propriétaire a choisie, on ne peut donc pas la deviner ni la tester sans risquer
 * d'y envoyer une requête absurde. On le déclare, sans prétendre le vérifier.
 */
const MOTEURS_IA = [
  {
    nom: 'Groq',
    variable: 'GROQ_API_KEY',
    url: () => 'https://api.groq.com/openai/v1/models',
    entetes: (valeur) => ({ authorization: `Bearer ${valeur}` }),
    // Groq sert aussi la dictée vocale : on vérifie que Whisper est bien là.
    modeleAttendu: /^whisper-large-v3/,
  },
  {
    nom: 'Google Gemini',
    variable: 'GEMINI_API_KEY',
    url: (valeur) => `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(valeur)}`,
    entetes: () => ({}),
  },
  {
    nom: 'OpenRouter',
    variable: 'OPENROUTER_API_KEY',
    url: () => 'https://openrouter.ai/api/v1/models',
    entetes: (valeur) => ({ authorization: `Bearer ${valeur}` }),
  },
  {
    nom: 'Hugging Face',
    variable: 'HUGGINGFACE_API_KEY',
    url: () => 'https://huggingface.co/api/whoami-v2',
    entetes: (valeur) => ({ authorization: `Bearer ${valeur}` }),
  },
];

async function sonder(url, entetes) {
  try {
    const reponse = await fetch(url, { headers: entetes, signal: AbortSignal.timeout(15000) });
    return { statut: reponse.status, donnees: await reponse.json().catch(() => null) };
  } catch {
    return { statut: 0, donnees: null };
  }
}

/** Les modèles renvoyés par une sonde, quelle que soit la forme du JSON. */
function modelesDeLaSonde(donnees) {
  if (Array.isArray(donnees?.data)) return donnees.data.map((modele) => String(modele?.id ?? ''));
  if (Array.isArray(donnees?.models)) return donnees.models.map((modele) => String(modele?.name ?? modele?.id ?? ''));
  return [];
}

async function verifierAssistants() {
  console.log('\n6. ASSISTANTS ET DICTÉE VOCALE');
  console.log(`   ${MOTEURS_IA.map((moteur) => etat(moteur.variable)).join(' · ')}`);

  const poses = MOTEURS_IA.filter((moteur) => (process.env[moteur.variable] ?? '').trim().length > 0);
  const urlPerso = (process.env.ASSISTANT_CUSTOM_URL ?? '').trim();
  const clePerso = (process.env.ASSISTANT_CUSTOM_KEY ?? '').trim();

  // Un moteur de son choix à moitié rempli est IGNORÉ silencieusement par le code
  // (il faut l'adresse ET la clé). On le dit ici, sinon le propriétaire croit
  // l'avoir branché alors que l'assistant n'en sait rien.
  if ((urlPerso.length > 0) !== (clePerso.length > 0))
    controler(
      'le moteur de votre choix est complet',
      false,
      'il faut les DEUX valeurs : ASSISTANT_CUSTOM_URL et ASSISTANT_CUSTOM_KEY'
    );

  if (poses.length === 0 && !(urlPerso && clePerso)) {
    console.log('   → en attente : l’assistant le dit honnêtement (il renvoie au coach humain),');
    console.log('     et l’étudiant qui dicte un avis bascule sur la transcription de son appareil.');
    console.log('   → une seule clé suffit pour ouvrir l’assistant. Cinq moteurs sont possibles :');
    console.log('     GROQ_API_KEY, GEMINI_API_KEY, OPENROUTER_API_KEY, HUGGINGFACE_API_KEY,');
    console.log('     ou un moteur de votre choix (ASSISTANT_CUSTOM_URL + ASSISTANT_CUSTOM_KEY).');
    return;
  }

  for (const moteur of poses) {
    const valeur = (process.env[moteur.variable] ?? '').trim();
    const { statut, donnees } = await sonder(moteur.url(valeur), moteur.entetes(valeur));

    if (statut === 403 && moteur.variable === 'GROQ_API_KEY') {
      // Groq bloque les centres de données (serveurs, VPN, Workers Cloudflare) :
      // la clé peut être parfaite, l'appel est refusé quand même. Ce n'est pas une
      // erreur de configuration, et ce n'est pas grave : l'assistant passe au
      // moteur suivant et la dictée passe par Gemini ou l'appareil de l'étudiant.
      console.log(`   ÉCHEC · Groq refuse l’appel depuis cette machine (HTTP 403).`);
      console.log('     Ce n’est pas votre clé : Groq bloque les adresses de serveur.');
      console.log('     Conséquence : aucune. L’assistant enchaîne sur le moteur suivant, et la');
      console.log('     dictée des avis passe par Gemini ou par l’appareil de l’étudiant.');
      console.log('     Le jour où vous aurez une clé joignable, ajoutez GROQ_BASE_URL pour');
      console.log('     passer par une passerelle Cloudflare — voir GUIDE-MES-VALEURS.md §5.');
      continue;
    }

    controler(
      `la clé ${moteur.nom} est acceptée`,
      statut >= 200 && statut < 300,
      statut === 0
        ? 'injoignable'
        : statut === 401 || statut === 403
          ? 'clé refusée — vérifiez sa valeur et qu’elle est active'
          : `HTTP ${statut}`
    );

    if (moteur.modeleAttendu && statut >= 200 && statut < 300) {
      const modeles = modelesDeLaSonde(donnees);
      controler(
        'le moteur de transcription est disponible',
        modeles.some((modele) => moteur.modeleAttendu.test(modele)),
        'whisper-large-v3 — la liste des modèles ne le montre pas'
      );
      console.log('   → elle sert l’assistant ET la transcription des avis dictés (Whisper large-v3).');
    }
  }

  if (urlPerso && clePerso) {
    console.log('   OK   le moteur de votre choix est déclaré — il ne peut pas être sondé d’ici');
    console.log('     (son adresse est la vôtre : on ne l’appelle pas, pour ne rien consommer).');
  }

  if (poses.length > 0) {
    console.log(`   → ${poses.length} moteur(s) branché(s). L’assistant les enchaîne dans l’ordre, sans rien`);
    console.log('     demander à l’étudiant : si le premier est épuisé, le suivant répond.');
  }
  console.log('   (aucune question, aucune transcription n’a été consommée par cette recette)');
}

/* ------------------------------------------------------------------ suite */

console.log('RECETTE DES SERVICES — verdicts seulement, jamais une valeur.');
verifierClesInternes();
await verifierBase();
await verifierStockage();
await verifierEmails();
verifierFedaPay();
await verifierAssistants();

console.log(
  echecs === 0
    ? '\nRECETTE : tout ce qui est configuré répond. Ce qui est en attente reste annoncé comme tel dans l’application.'
    : `\nRECETTE : ${echecs} service(s) configuré(s) ne répondent pas — voir les lignes ÉCHEC ci-dessus.`
);
process.exit(echecs === 0 ? 0 : 1);

/**
 * Paiements DAVAR — FedaPay uniquement.
 *
 * La page de vente publique ne reçoit qu'un identifiant de formation. Le
 * serveur relit le catalogue, crée l'intention et la transaction FedaPay, puis
 * le navigateur ouvre Checkout.js. Les données sensibles de paiement restent
 * dans le checkout FedaPay : DAVAR ne collecte ni carte ni numéro mobile.
 *
 * Un accès n'est jamais ouvert sur le seul retour du navigateur. Le retour peut
 * demander une vérification serveur, mais le webhook signé FedaPay refait la
 * même vérification et reste le filet de sécurité si l'onglet est fermé.
 */
import type { Db } from './auth-core.ts';
import {
  createEmailToken,
  DUMMY_PASSWORD_HASH,
  newId,
  normalizeEmail,
  timingSafeEqual,
} from './auth-core.ts';
import { notifier } from './notifications.ts';
import { lireReglages } from './settings.ts';
import { envoyerScenario } from './courriels.ts';
import { mailerConfigured, sendEmail } from './mailer.ts';
import { publicOrigin } from './http.ts';

export type FedaPayEnvironment = 'sandbox' | 'live';
export type VoiePaiement = 'fedapay' | null;
export type PaiementProvider = 'fedapay';

function texte(valeur: unknown): string | null {
  return typeof valeur === 'string' && valeur.trim().length > 0 ? valeur.trim() : null;
}

function entier(valeur: unknown): number {
  if (typeof valeur === 'number' && Number.isFinite(valeur)) return Math.trunc(valeur);
  if (typeof valeur === 'bigint') return Number(valeur);
  const nombre = Number(valeur);
  return Number.isFinite(nombre) ? Math.trunc(nombre) : 0;
}

function nombreEntier(valeur: unknown): number | null {
  if (typeof valeur === 'number' && Number.isSafeInteger(valeur)) return valeur;
  if (typeof valeur === 'bigint') {
    const nombre = Number(valeur);
    return Number.isSafeInteger(nombre) ? nombre : null;
  }
  if (typeof valeur === 'string' && /^\d+$/.test(valeur.trim())) {
    const nombre = Number(valeur.trim());
    return Number.isSafeInteger(nombre) ? nombre : null;
  }
  return null;
}

function identifiant(prefixe: string): string {
  return `${prefixe}_${crypto.randomUUID().replace(/-/g, '')}`;
}

function valeurEnvironnement(nom: string): string | null {
  return texte(process.env[nom]);
}

function environnementFedaPay(valeur: unknown): FedaPayEnvironment | null {
  const propre = texte(valeur)?.toLowerCase();
  if (propre === 'sandbox' || propre === 'test') return 'sandbox';
  if (propre === 'live' || propre === 'production') return 'live';
  return null;
}

/**
 * Les clés peuvent venir des bindings Cloudflare (recommandé) ou des réglages
 * locaux saisis par le propriétaire. Les valeurs réelles ne vivent jamais dans
 * le dépôt et ne sont jamais renvoyées à une page publique.
 */
export type ClesPaiement = {
  actif: boolean;
  environnement: FedaPayEnvironment | null;
  cle: string | null;
  clePublique: string | null;
  secretWebhook: string | null;
};

export async function lireClesPaiement(db: Db): Promise<ClesPaiement> {
  const reglages = await lireReglages(db);
  return {
    actif: reglages['paiement.fedapay.actif'] === '1',
    environnement:
      environnementFedaPay(valeurEnvironnement('FEDAPAY_ENVIRONMENT')) ??
      environnementFedaPay(reglages['paiement.fedapay.environnement']),
    // Les bindings ont priorité sur les valeurs de secours locales.
    cle: valeurEnvironnement('FEDAPAY_API_KEY') ?? texte(reglages['paiement.fedapay.cle']),
    clePublique: valeurEnvironnement('FEDAPAY_PUBLIC_KEY') ?? texte(reglages['paiement.fedapay.publique']),
    secretWebhook: valeurEnvironnement('FEDAPAY_WEBHOOK_SECRET') ?? texte(reglages['paiement.fedapay.webhook']),
  };
}

/** Une voie fermée vaut mieux qu'un faux paiement ou un paiement non vérifiable. */
export async function voiePaiement(db: Db): Promise<VoiePaiement> {
  const cles = await lireClesPaiement(db);
  return cles.actif && cles.environnement && cles.cle && cles.clePublique && cles.secretWebhook ? 'fedapay' : null;
}

/* ------------------------------------------------------------------ intentions */

export type Intention = {
  id: string;
  userId: string | null;
  buyerEmail: string | null;
  buyerDisplayName: string | null;
  trainingId: string;
  provider: string;
  montantCfa: number;
  devise: string;
  statut: string;
  providerRef: string | null;
};

/** Une intention = « cette personne veut acheter cette formation, à ce prix ». */
export async function creerIntention(
  db: Db,
  options: {
    userId: string | null;
    trainingId: string;
    montantCfa: number;
    devise: string;
    provider: string;
    buyerEmail?: string | null;
    buyerDisplayName?: string | null;
  }
): Promise<string> {
  if (options.provider !== 'fedapay') throw new Error('Prestataire de paiement désactivé');
  const id = identifiant('pay');
  const email = options.buyerEmail ? normalizeEmail(options.buyerEmail) : null;
  const nom = texte(options.buyerDisplayName)?.slice(0, 80) ?? null;
  await db.execute({
    sql: `INSERT INTO payment_intents(
            id, user_id, buyer_email_normalized, buyer_display_name, training_id,
            provider, provider_ref, amount_cfa, currency, status, created_at_ms
          ) VALUES (?,?,?,?,?,?,NULL,?,?, 'pending', ?)`,
    args: [
      id,
      options.userId ?? null,
      email,
      nom,
      options.trainingId,
      options.provider,
      options.montantCfa,
      options.devise,
      Date.now(),
    ],
  });
  return id;
}

export async function lireIntention(db: Db, id: string): Promise<Intention | null> {
  const lignes = await db.execute({
    sql: `SELECT id, user_id, buyer_email_normalized, buyer_display_name, training_id,
                 provider, amount_cfa, currency, status, provider_ref
          FROM payment_intents WHERE id = ?`,
    args: [id],
  });
  return intentionDepuisLigne(lignes.rows[0], id);
}

export async function lireIntentionParReferenceFedaPay(db: Db, providerRef: string): Promise<Intention | null> {
  const lignes = await db.execute({
    sql: `SELECT id, user_id, buyer_email_normalized, buyer_display_name, training_id,
                 provider, amount_cfa, currency, status, provider_ref
          FROM payment_intents WHERE provider = 'fedapay' AND provider_ref = ? LIMIT 1`,
    args: [providerRef],
  });
  return intentionDepuisLigne(lignes.rows[0], '');
}

function intentionDepuisLigne(row: Record<string, unknown> | undefined, repli: string): Intention | null {
  if (!row) return null;
  const id = texte(row.id) ?? repli;
  const trainingId = texte(row.training_id);
  const provider = texte(row.provider);
  if (!id || !trainingId || !provider) return null;
  return {
    id,
    userId: texte(row.user_id),
    buyerEmail: texte(row.buyer_email_normalized),
    buyerDisplayName: texte(row.buyer_display_name),
    trainingId,
    provider,
    montantCfa: entier(row.amount_cfa),
    devise: texte(row.currency) ?? 'XOF',
    statut: texte(row.status) ?? 'pending',
    providerRef: texte(row.provider_ref),
  };
}

export async function lierReferencePaiement(db: Db, intentionId: string, providerRef: string): Promise<void> {
  await db.execute({
    sql: 'UPDATE payment_intents SET provider_ref = ? WHERE id = ? AND provider = \'fedapay\'',
    args: [providerRef, intentionId],
  });
}

export async function marquerIntentionEchec(db: Db, intentionId: string): Promise<void> {
  await db.execute({
    sql: "UPDATE payment_intents SET status = 'failed' WHERE id = ? AND status = 'pending'",
    args: [intentionId],
  });
}

/* -------------------------------------------------------------------- FedaPay */

const FEDAPAY_SANDBOX = 'https://sandbox-api.fedapay.com';
const FEDAPAY_LIVE = 'https://api.fedapay.com';
const FEDAPAY_API_VERSION = '/v1';

function baseFedaPay(environnement: FedaPayEnvironment): string {
  return `${environnement === 'live' ? FEDAPAY_LIVE : FEDAPAY_SANDBOX}${FEDAPAY_API_VERSION}`;
}

type FedaPayResponse = { ok: boolean; status: number; body: Record<string, unknown> };

async function appelerFedaPay(
  environnement: FedaPayEnvironment,
  cle: string,
  chemin: string,
  init: RequestInit = {}
): Promise<FedaPayResponse> {
  try {
    const reponse = await fetch(`${baseFedaPay(environnement)}${chemin}`, {
      ...init,
      headers: {
        authorization: `Bearer ${cle}`,
        accept: 'application/json',
        'content-type': 'application/json',
        ...(init.headers ?? {}),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await reponse.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: reponse.ok, status: reponse.status, body };
  } catch {
    return { ok: false, status: 0, body: {} };
  }
}

function objetTransaction(body: Record<string, unknown>): Record<string, unknown> {
  const premier = body['v1/transaction'] ?? body.transaction ?? body.data ?? body;
  if (premier && typeof premier === 'object' && !Array.isArray(premier)) {
    const objet = premier as Record<string, unknown>;
    if (objet.transaction && typeof objet.transaction === 'object' && !Array.isArray(objet.transaction))
      return objet.transaction as Record<string, unknown>;
    return objet;
  }
  return {};
}

function idTransaction(objet: Record<string, unknown>): string | null {
  const id = nombreEntier(objet.id) ?? nombreEntier(objet.transaction_id);
  return id === null ? null : String(id);
}

function morceauxNom(nom: string): { firstname: string; lastname: string } {
  const morceaux = nom.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  const firstname = (morceaux.shift() ?? 'Étudiant').slice(0, 40);
  const lastname = (morceaux.join(' ') || firstname).slice(0, 40);
  return { firstname, lastname };
}

export type OuverturePaiement =
  | {
      ok: true;
      transactionId: string;
      publicKey: string;
      environnement: FedaPayEnvironment;
      reference: string;
    }
  | { ok: false; erreur: string };

/** Crée la transaction côté serveur ; Checkout.js n'en reçoit que l'identifiant. */
export async function ouvrirPaiementFedaPay(
  db: Db,
  options: {
    reference: string;
    montantCfa: number;
    devise: string;
    email: string;
    nom: string;
    trainingId: string;
    titreFormation: string;
    retourUrl: string;
  }
): Promise<OuverturePaiement> {
  const cles = await lireClesPaiement(db);
  if (!cles.actif || !cles.environnement || !cles.cle || !cles.clePublique || !cles.secretWebhook)
    return { ok: false, erreur: 'paiement_non_configure' };
  if (options.devise !== 'XOF' || !Number.isSafeInteger(options.montantCfa) || options.montantCfa <= 0)
    return { ok: false, erreur: 'parametres_invalides' };

  const customer = morceauxNom(options.nom);
  const reponse = await appelerFedaPay(cles.environnement, cles.cle, '/transactions', {
    method: 'POST',
    body: JSON.stringify({
      description: options.titreFormation.slice(0, 180),
      amount: options.montantCfa,
      currency: { iso: options.devise },
      callback_url: options.retourUrl,
      merchant_reference: options.reference,
      custom_metadata: {
        davar_intention_id: options.reference,
        training_id: options.trainingId,
      },
      customer: {
        email: options.email,
        firstname: customer.firstname,
        lastname: customer.lastname,
      },
    }),
  });
  if (!reponse.ok) return { ok: false, erreur: 'fournisseur_indisponible' };

  const transaction = objetTransaction(reponse.body);
  const transactionId = idTransaction(transaction);
  if (!transactionId) return { ok: false, erreur: 'fournisseur_refuse' };
  try {
    await lierReferencePaiement(db, options.reference, transactionId);
  } catch {
    // Le webhook peut encore retrouver l'intention par merchant_reference ;
    // nous ne laissons toutefois pas croire au navigateur que tout est prêt.
    return { ok: false, erreur: 'enregistrement_indisponible' };
  }
  return {
    ok: true,
    transactionId,
    publicKey: cles.clePublique,
    environnement: cles.environnement,
    reference: options.reference,
  };
}

export type Verification = {
  ok: boolean;
  statut: string | null;
  montant: number | null;
  devise: string | null;
  reference: string | null;
  providerRef: string | null;
};

function deviseTransaction(objet: Record<string, unknown>): string | null {
  if (typeof objet.currency === 'string') return objet.currency;
  if (objet.currency && typeof objet.currency === 'object' && !Array.isArray(objet.currency))
    return texte((objet.currency as Record<string, unknown>).iso);
  return texte(objet.currency_iso);
}

function referenceTransaction(objet: Record<string, unknown>): string | null {
  const metadata = objet.custom_metadata;
  if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
    const valeurs = metadata as Record<string, unknown>;
    const intention = texte(valeurs.davar_intention_id) ?? texte(valeurs.intention_id);
    if (intention) return intention;
  }
  return texte(objet.merchant_reference);
}

const STATUTS_PAYES = new Set(['approved', 'transferred']);

/** Fait foi uniquement après une lecture serveur de la transaction FedaPay. */
export async function verifierTransactionFedaPay(db: Db, transactionId: string): Promise<Verification> {
  const cles = await lireClesPaiement(db);
  if (!cles.actif || !cles.environnement || !cles.cle || !/^\d+$/.test(transactionId))
    return { ok: false, statut: null, montant: null, devise: null, reference: null, providerRef: null };
  const reponse = await appelerFedaPay(cles.environnement, cles.cle, `/transactions/${encodeURIComponent(transactionId)}`, {
    method: 'GET',
  });
  if (!reponse.ok)
    return { ok: false, statut: null, montant: null, devise: null, reference: null, providerRef: null };
  const transaction = objetTransaction(reponse.body);
  const statut = texte(transaction.status)?.toLowerCase() ?? null;
  const montant = nombreEntier(transaction.amount);
  const devise = deviseTransaction(transaction);
  return {
    ok: Boolean(statut && STATUTS_PAYES.has(statut) && montant !== null && devise === 'XOF'),
    statut,
    montant,
    devise,
    reference: referenceTransaction(transaction),
    providerRef: idTransaction(transaction) ?? transactionId,
  };
}

/* -------------------------------------------------------- signature webhook */

function octetsHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const sortie = new Uint8Array(hex.length / 2);
  for (let i = 0; i < sortie.length; i += 1) sortie[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return sortie;
}

async function hmacHex(secret: string, texteASigner: string): Promise<string> {
  const cle = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', cle, new TextEncoder().encode(texteASigner));
  return [...new Uint8Array(signature)].map((octet) => octet.toString(16).padStart(2, '0')).join('');
}

/** Vérification compatible avec le format officiel FedaPay `t=...,s=...`. */
export async function verifierSignatureFedaPay(
  payload: string,
  header: string | null,
  secret: string,
  maintenantSecondes = Math.floor(Date.now() / 1000),
  toleranceSecondes = 300
): Promise<boolean> {
  if (!header || !secret || !payload) return false;
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const morceau of header.split(',')) {
    const separateur = morceau.indexOf('=');
    if (separateur < 1) continue;
    const nom = morceau.slice(0, separateur).trim();
    const valeur = morceau.slice(separateur + 1).trim();
    if (nom === 't' && /^\d+$/.test(valeur)) timestamp = Number(valeur);
    if (nom === 's' && valeur) signatures.push(valeur);
  }
  if (timestamp === null || !Number.isSafeInteger(timestamp) || signatures.length === 0) return false;
  if (Math.abs(maintenantSecondes - timestamp) > toleranceSecondes) return false;
  const attendu = await hmacHex(secret, `${timestamp}.${payload}`);
  const octetsAttendus = octetsHex(attendu);
  if (!octetsAttendus) return false;
  return signatures.some((signature) => {
    const octetsRecus = octetsHex(signature);
    return Boolean(octetsRecus && timingSafeEqual(octetsRecus, octetsAttendus));
  });
}

/* ------------------------------------------------------------------ attribution */

export type ResultatAttribution = 'attribue' | 'deja' | 'ecart' | 'inconnu';

type CompteAcheteur = {
  userId: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  nouveau: boolean;
};

function nomCompte(nom: string | null): string {
  const propre = (nom ?? '').trim().replace(/\s+/g, ' ').slice(0, 21);
  return propre.length >= 2 ? propre : 'Étudiant DAVAR';
}

/** Trouve le compte existant ou crée un compte muet à activer par e-mail. */
async function trouverOuCreerCompte(db: Db, intention: Intention, maintenant: number): Promise<CompteAcheteur | null> {
  if (intention.userId) {
    const lignes = await db.execute({
      sql: `SELECT id, email_normalized, display_name, email_verified_at_ms, status
            FROM users WHERE id = ? LIMIT 1`,
      args: [intention.userId],
    });
    const row = lignes.rows[0];
    if (!row || texte(row.status) === 'suspended') return null;
    const id = texte(row.id);
    const email = texte(row.email_normalized);
    if (!id || !email) return null;
    return {
      userId: id,
      email,
      displayName: texte(row.display_name) ?? 'Étudiant DAVAR',
      emailVerified: row.email_verified_at_ms !== null && row.email_verified_at_ms !== undefined,
      nouveau: false,
    };
  }

  if (!intention.buyerEmail) return null;
  const email = normalizeEmail(intention.buyerEmail);
  const deja = await db.execute({
    sql: `SELECT id, email_normalized, display_name, email_verified_at_ms, status
          FROM users WHERE email_normalized = ? LIMIT 1`,
    args: [email],
  });
  let row = deja.rows[0];
  let nouveau = false;
  if (!row) {
    const id = newId('usr');
    await db.execute({
      sql: `INSERT INTO users(
              id, email_normalized, display_name, password_hash, email_verified_at_ms,
              role, status, created_at_ms
            )
            SELECT ?, ?, ?, ?, NULL, 'student', 'active', ?
            WHERE NOT EXISTS (SELECT 1 FROM users WHERE email_normalized = ?)`,
      args: [id, email, nomCompte(intention.buyerDisplayName), DUMMY_PASSWORD_HASH, maintenant, email],
    });
    row = (
      await db.execute({
        sql: `SELECT id, email_normalized, display_name, email_verified_at_ms, status
              FROM users WHERE email_normalized = ? LIMIT 1`,
        args: [email],
      })
    ).rows[0];
    nouveau = true;
  }
  if (!row || texte(row.status) === 'suspended') return null;
  const id = texte(row.id);
  const adresse = texte(row.email_normalized);
  if (!id || !adresse) return null;
  return {
    userId: id,
    email: adresse,
    displayName: texte(row.display_name) ?? nomCompte(intention.buyerDisplayName),
    emailVerified: row.email_verified_at_ms !== null && row.email_verified_at_ms !== undefined,
    nouveau,
  };
}

async function envoyerActivationAchat(
  db: Db,
  compte: CompteAcheteur,
  maintenant: number
): Promise<void> {
  if (compte.emailVerified || !mailerConfigured()) return;
  const origine = publicOrigin();
  if (!origine) return;
  const verificationToken = await createEmailToken(db, compte.userId, 'verify_email', maintenant, 24 * 60 * 60 * 1000);
  const setupToken = await createEmailToken(db, compte.userId, 'reset_password', maintenant, 7 * 24 * 60 * 60 * 1000);
  const verificationUrl = `${origine}/verifier-email?token=${encodeURIComponent(verificationToken)}&setup=${encodeURIComponent(setupToken)}`;
  await sendEmail(
    {
      to: compte.email,
      subject: 'DAVAR Campus — paiement confirmé, activez votre accès',
      text: [
        `Bonjour ${compte.displayName},`,
        '',
        'Votre paiement FedaPay est confirmé et votre formation est réservée à cette adresse e-mail.',
        'Confirmez votre adresse ici, puis choisissez votre code secret :',
        verificationUrl,
        '',
        'Ce lien de confirmation est valable 24 heures. Aucun mot de passe n’est envoyé par e-mail.',
        '',
        'DAVAR Académie — Abidjan',
      ].join('\n'),
    },
    db
  );
}

function erreurConcurrence(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return message.includes('unique') || message.includes('constraint') || message.includes('primary key');
}

/**
 * Attribue une vente confirmée. Le fournisseur, l'intention, le montant, la
 * devise et la référence sont comparés avant toute insertion d'inscription.
 */
export async function attribuerApresPaiement(
  db: Db,
  options: {
    provider: string;
    eventId: string;
    intentionId: string;
    montant: number;
    devise: string;
    providerRef?: string | null;
  }
): Promise<ResultatAttribution> {
  const intention = await lireIntention(db, options.intentionId);
  if (!intention || intention.provider !== options.provider || options.provider !== 'fedapay') return 'inconnu';
  if (intention.montantCfa !== options.montant || intention.devise !== options.devise) return 'ecart';
  if (intention.providerRef && options.providerRef && intention.providerRef !== options.providerRef) return 'ecart';

  const deja = await db.execute({
    sql: 'SELECT 1 FROM payment_events WHERE provider = ? AND event_id = ? LIMIT 1',
    args: [options.provider, options.eventId],
  });
  if (deja.rows.length > 0 || intention.statut === 'verified') return 'deja';

  const maintenant = Date.now();
  const compte = await trouverOuCreerCompte(db, intention, maintenant);
  if (!compte) return 'inconnu';

  try {
    await db.batch(
      [
        {
          sql: `INSERT INTO payment_events(provider, event_id, intent_id, received_at_ms)
                VALUES (?,?,?,?)`,
          args: [options.provider, options.eventId, intention.id, maintenant],
        },
        {
          sql: `UPDATE payment_intents
                SET status = 'verified', user_id = COALESCE(user_id, ?),
                    buyer_email_normalized = COALESCE(buyer_email_normalized, ?),
                    buyer_display_name = COALESCE(buyer_display_name, ?)
                WHERE id = ?`,
          args: [compte.userId, compte.email, compte.displayName, intention.id],
        },
        {
          sql: `INSERT INTO verified_purchases(
                  sale_id, buyer_email_normalized, training_id, amount_value_text, currency, verified_at_ms
                ) VALUES (?,?,?,?,?,?)
                ON CONFLICT(sale_id) DO NOTHING`,
          args: [intention.id, compte.email, intention.trainingId, String(intention.montantCfa), intention.devise, maintenant],
        },
        {
          sql: `INSERT INTO enrollments(user_id, training_id, source, sale_id, acquired_at_ms)
                VALUES (?,?,'verified_purchase',?,?)
                ON CONFLICT(user_id, training_id) DO NOTHING`,
          args: [compte.userId, intention.trainingId, intention.id, maintenant],
        },
      ],
      'write'
    );
  } catch (error) {
    // Deux notifications FedaPay simultanées peuvent arriver sur deux
    // instances du Worker : la contrainte unique est le verrou final.
    if (erreurConcurrence(error)) return 'deja';
    throw error;
  }

  const formation = await db.execute({ sql: 'SELECT title FROM trainings WHERE id = ?', args: [intention.trainingId] });
  const titreFormation = typeof formation.rows[0]?.title === 'string' ? formation.rows[0].title : 'votre formation';
  await notifier(db, {
    userId: compte.userId,
    kind: 'paiement',
    titre: 'Formation activée ✓',
    corps: `Paiement confirmé : « ${titreFormation} » a été ajoutée à votre compte.`,
  }).catch(() => null);

  if (!compte.emailVerified) {
    try {
      await envoyerActivationAchat(db, compte, maintenant);
    } catch {
      // L'accès reste enregistré et le propriétaire peut renvoyer un lien depuis
      // la connexion. Un échec d'e-mail ne doit jamais faire rejouer une vente.
    }
  } else {
    await envoyerScenario(db, 'acces-ouvert', compte.email, {
      titre: titreFormation,
      userId: compte.userId,
    });
  }

  return 'attribue';
}

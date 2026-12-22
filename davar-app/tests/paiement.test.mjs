/**
 * Le rattachement d'un paiement FedaPay, exécuté sur SQLite local.
 * Aucun appel réseau ni secret marchand réel : les assertions portent sur
 * l'intention serveur, le compte invité et l'idempotence du webhook.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
import { applyAllMigrations } from './helpers/migrations.mjs';
import { registerUser } from '../lib/server/auth-core.ts';
import {
  attribuerApresPaiement,
  creerIntention,
  verifierSignatureFedaPay,
  voiePaiement,
} from '../lib/server/paiement.ts';
import { ecrireReglages, lireReglages, reglagesSansSecrets } from '../lib/server/settings.ts';

process.env.APP_ENV = 'development';
process.env.AUTH_PBKDF2_ITERATIONS = '10000';

async function baseFraiche() {
  const client = createClient({
    url: `file:${join(mkdtempSync(join(tmpdir(), 'davar-paiement-')), 'test.db')}`,
  });
  await applyAllMigrations(client);
  await client.execute(
    "INSERT INTO trainings(id,title,price_cfa,published) VALUES ('t-orateur','Devenir un excellent orateur',45000,1)"
  );
  const inscription = await registerUser(client, {
    email: 'marie@example.com',
    displayName: 'Marie',
    password: 'Orateur-2026',
  });
  return { db: client, userId: inscription.userId };
}

const MONTANT = 45_000;
const FEDAPAY_ENV_KEYS = ['FEDAPAY_ENVIRONMENT', 'FEDAPAY_API_KEY', 'FEDAPAY_PUBLIC_KEY', 'FEDAPAY_WEBHOOK_SECRET'];
const FEDAPAY_ENV_ORIGINALS = Object.fromEntries(FEDAPAY_ENV_KEYS.map((key) => [key, process.env[key]]));
for (const key of FEDAPAY_ENV_KEYS) delete process.env[key];

after(() => {
  for (const key of FEDAPAY_ENV_KEYS) {
    if (FEDAPAY_ENV_ORIGINALS[key] === undefined) delete process.env[key];
    else process.env[key] = FEDAPAY_ENV_ORIGINALS[key];
  }
});

async function configurerPaiement(db) {
  process.env.FEDAPAY_ENVIRONMENT = 'sandbox';
  process.env.FEDAPAY_API_KEY = 'sk_sandbox_test';
  process.env.FEDAPAY_PUBLIC_KEY = 'pk_sandbox_test';
  process.env.FEDAPAY_WEBHOOK_SECRET = 'wh_test_secret';
  await ecrireReglages(db, { 'paiement.fedapay.actif': '1' });
}

test('paiement FedaPay confirmé : la formation est attribuée et annoncée', async () => {
  const { db, userId } = await baseFraiche();
  const intention = await creerIntention(db, {
    userId,
    buyerEmail: 'marie@example.com',
    buyerDisplayName: 'Marie',
    trainingId: 't-orateur',
    montantCfa: MONTANT,
    devise: 'XOF',
    provider: 'fedapay',
  });

  const resultat = await attribuerApresPaiement(db, {
    provider: 'fedapay',
    eventId: 'transaction.approved:123456',
    intentionId: intention,
    providerRef: '123456',
    montant: MONTANT,
    devise: 'XOF',
  });
  assert.equal(resultat, 'attribue');

  const inscriptions = await db.execute({
    sql: 'SELECT source FROM enrollments WHERE user_id = ? AND training_id = ?',
    args: [userId, 't-orateur'],
  });
  assert.equal(inscriptions.rows.length, 1);
  assert.equal(inscriptions.rows[0].source, 'verified_purchase');

  const intentions = await db.execute({
    sql: 'SELECT status FROM payment_intents WHERE id = ?',
    args: [intention],
  });
  assert.equal(String(intentions.rows[0].status), 'verified');
});

test('un achat public crée un compte à activer par e-mail sans mot de passe envoyé', async () => {
  const { db } = await baseFraiche();
  const intention = await creerIntention(db, {
    userId: null,
    buyerEmail: 'awa@example.com',
    buyerDisplayName: 'Awa Kone',
    trainingId: 't-orateur',
    montantCfa: MONTANT,
    devise: 'XOF',
    provider: 'fedapay',
  });
  assert.equal(
    await attribuerApresPaiement(db, {
      provider: 'fedapay',
      eventId: 'transaction.approved:guest-1',
      intentionId: intention,
      providerRef: 'guest-1',
      montant: MONTANT,
      devise: 'XOF',
    }),
    'attribue'
  );

  const compte = await db.execute({
    sql: 'SELECT id, email_verified_at_ms, password_hash FROM users WHERE email_normalized = ?',
    args: ['awa@example.com'],
  });
  assert.equal(compte.rows.length, 1);
  assert.equal(compte.rows[0].email_verified_at_ms, null);
  assert.ok(String(compte.rows[0].password_hash).startsWith('pbkdf2-sha256$'));
  const enrollment = await db.execute({
    sql: `SELECT e.user_id FROM enrollments e JOIN users u ON u.id = e.user_id
          WHERE u.email_normalized = ? AND e.training_id = ?`,
    args: ['awa@example.com', 't-orateur'],
  });
  assert.equal(enrollment.rows.length, 1);
});

test('le même événement rejoué n’attribue jamais deux fois', async () => {
  const { db, userId } = await baseFraiche();
  const intention = await creerIntention(db, {
    userId,
    trainingId: 't-orateur',
    montantCfa: MONTANT,
    devise: 'XOF',
    provider: 'fedapay',
  });
  const evenement = {
    provider: 'fedapay',
    eventId: 'transaction.approved:999',
    intentionId: intention,
    providerRef: '999',
    montant: MONTANT,
    devise: 'XOF',
  };
  assert.equal(await attribuerApresPaiement(db, evenement), 'attribue');
  assert.equal(await attribuerApresPaiement(db, evenement), 'deja');

  const inscriptions = await db.execute({
    sql: 'SELECT COUNT(*) AS n FROM enrollments WHERE user_id = ?',
    args: [userId],
  });
  assert.equal(Number(inscriptions.rows[0].n), 1);
});

test('un montant qui ne correspond pas à l’intention n’ouvre aucun accès', async () => {
  const { db, userId } = await baseFraiche();
  const intention = await creerIntention(db, {
    userId,
    trainingId: 't-orateur',
    montantCfa: MONTANT,
    devise: 'XOF',
    provider: 'fedapay',
  });
  const resultat = await attribuerApresPaiement(db, {
    provider: 'fedapay',
    eventId: 'transaction.approved:1',
    intentionId: intention,
    providerRef: '1',
    montant: 100,
    devise: 'XOF',
  });
  assert.equal(resultat, 'ecart');

  const inscriptions = await db.execute({
    sql: 'SELECT COUNT(*) AS n FROM enrollments WHERE user_id = ?',
    args: [userId],
  });
  assert.equal(Number(inscriptions.rows[0].n), 0);
});

test('une intention inconnue n’ouvre aucun accès', async () => {
  const { db } = await baseFraiche();
  const resultat = await attribuerApresPaiement(db, {
    provider: 'fedapay',
    eventId: 'transaction.approved:1',
    intentionId: 'pay_inexistant',
    montant: MONTANT,
    devise: 'XOF',
  });
  assert.equal(resultat, 'inconnu');
});

test('la voie FedaPay exige activation, API, clé publique et secret webhook', async () => {
  const { db } = await baseFraiche();
  assert.equal(await voiePaiement(db), null);
  await ecrireReglages(db, { 'paiement.fedapay.cle': 'sk_sandbox_test' });
  assert.equal(await voiePaiement(db), null);
  await configurerPaiement(db);
  assert.equal(await voiePaiement(db), 'fedapay');
});

test('les secrets FedaPay ne sont ni écrits dans Turso ni renvoyés aux réglages client', async () => {
  for (const key of FEDAPAY_ENV_KEYS) delete process.env[key];
  const { db } = await baseFraiche();
  const ecrites = await ecrireReglages(db, {
    'paiement.fedapay.actif': '1',
    'paiement.fedapay.cle': 'sk_sandbox_test',
    'paiement.fedapay.publique': 'pk_sandbox_test',
    'paiement.fedapay.webhook': 'wh_test_secret',
  });
  assert.equal(ecrites, 1, 'seul le drapeau d’activation est un réglage applicatif');
  assert.equal(await voiePaiement(db), null, 'les valeurs éventuellement anciennes de Turso ne branchent pas FedaPay');
  const reglages = await lireReglages(db);
  assert.equal(reglages['paiement.fedapay.cle'], '');
  assert.equal(reglages['paiement.fedapay.publique'], '');
  assert.equal(reglages['paiement.fedapay.webhook'], '');
  const publics = reglagesSansSecrets(reglages);
  assert.equal(publics['paiement.fedapay.cle'], undefined);
  assert.equal(publics['paiement.fedapay.publique'], undefined);
  assert.equal(publics['paiement.fedapay.webhook'], undefined);
});

test('la signature FedaPay vérifie le corps brut et la fenêtre de temps', async () => {
  const payload = '{"name":"transaction.approved","entity":{"id":42}}';
  const secret = 'wh_test_secret';
  const timestamp = 1_800_000_000;
  const signature = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  const header = `t=${timestamp},s=${signature}`;
  assert.equal(await verifierSignatureFedaPay(payload, header, secret, timestamp), true);
  assert.equal(await verifierSignatureFedaPay(`${payload} `, header, secret, timestamp), false);
  assert.equal(await verifierSignatureFedaPay(payload, header, secret, timestamp + 301), false);
});

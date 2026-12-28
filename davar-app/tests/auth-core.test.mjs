/**
 * Tests locaux du noyau d'authentification : base libSQL sur fichier temporaire,
 * aucun accès réseau, aucun secret réel. Exécution :
 *   npm test
 */
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyAllMigrations } from './helpers/migrations.mjs';
import {
  AuthError,
  SESSION_IDLE_TIMEOUT_MS,
  assertPasswordPolicy,
  claimPurchasesForVerifiedUser,
  consumeEmailToken,
  consumeRateLimit,
  createEmailToken,
  createSession,
  lireJetonReset,
  reinitialiserMotDePasseClient,
  hashPassword,
  loginUser,
  normalizeEmail,
  registerUser,
  resolveSession,
  revokeSession,
  verifyPassword,
} from '../lib/server/auth-core.ts';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';

// Itérations réduites : ici on teste la logique, pas le coût du hachage.
process.env.APP_ENV = 'development';
process.env.AUTH_PBKDF2_ITERATIONS = '10000';

const basesOuvertes = new Set();

async function freshDb() {
  const client = createClient({ url: pathToFileURL(join(mkdtempSync(join(tmpdir(), 'davar-test-')), 'test.db')).href });
  await applyAllMigrations(client);
  basesOuvertes.add(client);
  return client;
}

// Windows garde les descripteurs SQLite plus longtemps : fermer chaque base
// après son test évite qu’un fichier de test bloque le worker Node suivant.
afterEach(async () => {
  const bases = [...basesOuvertes];
  basesOuvertes.clear();
  await Promise.all(bases.map((db) => db.close()));
});

const STRONG_PASSWORD = 'Formation-Davar-2026!';

test('schéma 002 présent : auth, contenu et progression', async () => {
  const db = await freshDb();
  const tables = (await db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")).rows.map(
    (row) => row.name
  );
  for (const table of ['email_tokens', 'rate_limits', 'course_modules', 'course_lessons', 'lesson_completions'])
    assert.ok(tables.includes(table), `table manquante : ${table}`);
  const columns = (await db.execute('PRAGMA table_info(trainings)')).rows.map((row) => row.name);
  assert.ok(columns.includes('description') && columns.includes('buy_url'));
});

test('e-mail normalisé et mot de passe faible refusé', () => {
  assert.equal(normalizeEmail('  Etudiant@Exemple.COM '), 'etudiant@exemple.com');
  assert.throws(() => normalizeEmail('pas-un-email'), AuthError);
  assert.throws(() => assertPasswordPolicy('court', 'etudiant@exemple.com'), AuthError);
  assert.throws(() => assertPasswordPolicy('motdepasse', 'etudiant@exemple.com'), AuthError);
  assert.equal(assertPasswordPolicy(STRONG_PASSWORD, 'etudiant@exemple.com'), STRONG_PASSWORD);
});

test('hachage : jamais le mot de passe en clair, mauvais mot de passe refusé', async () => {
  const stored = await hashPassword(STRONG_PASSWORD);
  assert.ok(stored.startsWith('pbkdf2-sha256$'));
  assert.ok(!stored.includes(STRONG_PASSWORD));
  assert.equal((await verifyPassword(STRONG_PASSWORD, stored)).ok, true);
  assert.equal((await verifyPassword(`${STRONG_PASSWORD}x`, stored)).ok, false);
  assert.equal((await verifyPassword(STRONG_PASSWORD, 'pbkdf2-sha256$abc$zz$zz')).ok, false);
  assert.equal((await verifyPassword(STRONG_PASSWORD, 'argon2id$v=19$m=1,t=1,p=1$x$y')).ok, false);
});

test('inscription : compte non vérifié, connexion refusée, puis session après confirmation', async () => {
  const db = await freshDb();
  const registration = await registerUser(db, {
    email: 'Etudiant@Exemple.COM',
    displayName: 'Awa Koné',
    password: STRONG_PASSWORD,
  });

  const storedToken = await db.execute('SELECT token_hash, purpose, used_at_ms FROM email_tokens WHERE user_id = ?', [
    registration.userId,
  ]);
  assert.equal(storedToken.rows.length, 1);
  assert.notEqual(storedToken.rows[0].token_hash, registration.verificationToken, 'jeton stocké en clair');
  assert.equal(storedToken.rows[0].token_hash.length, 64);

  await assert.rejects(
    () => loginUser(db, { email: 'etudiant@exemple.com', password: STRONG_PASSWORD }),
    (error) => error instanceof AuthError && error.code === 'email_not_verified'
  );

  await assert.rejects(
    () => loginUser(db, { email: 'etudiant@exemple.com', password: 'mauvais-mot-de-passe' }),
    (error) => error instanceof AuthError && error.code === 'invalid_credentials'
  );

  const consumed = await consumeEmailToken(db, registration.verificationToken, 'verify_email');
  assert.equal(consumed.userId, registration.userId);
  await assert.rejects(
    () => consumeEmailToken(db, registration.verificationToken, 'verify_email'),
    (error) => error instanceof AuthError && error.code === 'invalid_token'
  );

  const session = await loginUser(db, { email: 'etudiant@exemple.com', password: STRONG_PASSWORD, ipHash: 'ip-de-test' });
  assert.equal(session.user.emailVerified, true);
  assert.equal(session.user.role, 'student');

  const resolved = await resolveSession(db, session.token);
  assert.equal(resolved?.id, registration.userId);
  assert.equal(await resolveSession(db, `${session.token.slice(0, -1)}X`), null);

  await revokeSession(db, session.token);
  assert.equal(await resolveSession(db, session.token), null);
});

test('inscription : adresse déjà utilisée refusée sans révéler le mot de passe', async () => {
  const db = await freshDb();
  await registerUser(db, { email: 'doublon@exemple.com', displayName: 'Premier', password: STRONG_PASSWORD });
  await assert.rejects(
    () => registerUser(db, { email: 'DOUBLON@exemple.com', displayName: 'Second', password: STRONG_PASSWORD }),
    (error) => error instanceof AuthError && error.code === 'email_taken'
  );
});

test('rattachement Chariow : rien avant confirmation, une seule fois après', async () => {
  const db = await freshDb();
  await db.execute({
    sql: "INSERT INTO trainings(id,title,price_cfa,chariow_product_id,published) VALUES ('t-orateur','Devenir un excellent orateur',45000,'prd_6wx1czzp',1)",
  });
  const registration = await registerUser(db, {
    email: 'acheteur@exemple.com',
    displayName: 'Acheteur Externe',
    password: STRONG_PASSWORD,
  });

  // Vente Chariow déjà vérifiée par le webhook, avant même la confirmation d'e-mail.
  await db.execute({
    sql: `INSERT INTO verified_purchases(sale_id,buyer_email_normalized,training_id,amount_value_text,currency,verified_at_ms)
          VALUES ('sal_test_0001','acheteur@exemple.com','t-orateur','45000','XOF',?)`,
    args: [Date.now()],
  });
  await db.execute({
    sql: "INSERT INTO pulse_deliveries(delivery_id,sale_id,received_at_ms) VALUES ('dlv_test_0001','sal_test_0001',?)",
    args: [Date.now()],
  });

  assert.equal(await claimPurchasesForVerifiedUser(db, registration.userId), 0, 'accès accordé avant vérification');

  await consumeEmailToken(db, registration.verificationToken, 'verify_email');
  assert.equal(await claimPurchasesForVerifiedUser(db, registration.userId), 1);
  assert.equal(await claimPurchasesForVerifiedUser(db, registration.userId), 0, 'inscription dupliquée');

  const enrollments = await db.execute('SELECT training_id, source, sale_id FROM enrollments WHERE user_id = ?', [
    registration.userId,
  ]);
  assert.equal(enrollments.rows.length, 1);
  assert.equal(enrollments.rows[0].training_id, 't-orateur');
  assert.equal(enrollments.rows[0].source, 'verified_purchase');
  assert.equal(enrollments.rows[0].sale_id, 'sal_test_0001');
});

test('limitation de débit : troisième tentative bloquée dans la fenêtre', async () => {
  const db = await freshDb();
  const options = { limit: 2, windowMs: 60_000 };
  assert.equal((await consumeRateLimit(db, 'login.email:test', options)).allowed, true);
  assert.equal((await consumeRateLimit(db, 'login.email:test', options)).allowed, true);
  const blocked = await consumeRateLimit(db, 'login.email:test', options);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0 && blocked.retryAfterSeconds <= 60);
  const later = await consumeRateLimit(db, 'login.email:test', { ...options, now: Date.now() + 60_001 });
  assert.equal(later.allowed, true);
});

test('une session est groupée par contexte navigateur sans stocker le cookie en clair', async () => {
  const db = await freshDb();
  const registration = await registerUser(db, {
    email: 'contexte@exemple.com',
    displayName: 'Contexte Test',
    password: STRONG_PASSWORD,
  });
  const now = 1_700_000_000_000;
  const session = await createSession(db, registration.userId, now, undefined, {
    deviceKey: 'cookie-de-contexte-test-12345678901234567890',
    deviceName: 'Edge sur Windows',
    browserName: 'Edge',
    operatingSystem: 'Windows',
  });
  const stored = await db.execute(
    'SELECT device_hash, device_name, browser_name, os_name, context_kind FROM sessions WHERE user_id = ?',
    [registration.userId]
  );
  assert.equal(stored.rows[0].device_hash.length, 64);
  assert.notEqual(stored.rows[0].device_hash, 'cookie-de-contexte-test-12345678901234567890');
  assert.equal(stored.rows[0].device_name, 'Edge sur Windows');
  assert.equal(stored.rows[0].browser_name, 'Edge');
  assert.equal(stored.rows[0].os_name, 'Windows');
  assert.equal(stored.rows[0].context_kind, 'browser');

  assert.ok(await resolveSession(db, session.token, now + SESSION_IDLE_TIMEOUT_MS - 1));
  assert.ok(
    await resolveSession(db, session.token, now + SESSION_IDLE_TIMEOUT_MS * 2 - 2),
    'une requête active renouvelle la fenêtre glissante'
  );
  assert.equal(
    await resolveSession(db, session.token, now + SESSION_IDLE_TIMEOUT_MS * 3),
    null,
    'une session inactive dépasse la fenêtre depuis sa dernière activité'
  );
});

test('session expirée refusée et supprimée', async () => {
  const db = await freshDb();
  const registration = await registerUser(db, {
    email: 'expire@exemple.com',
    displayName: 'Compte Test',
    password: STRONG_PASSWORD,
  });
  await consumeEmailToken(db, registration.verificationToken, 'verify_email');
  const past = Date.now() - 40 * 24 * 60 * 60 * 1000;
  const { token } = await createSession(db, registration.userId, past, 30 * 24 * 60 * 60 * 1000);
  assert.equal(await resolveSession(db, token), null);
  const remaining = await db.execute('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?', [registration.userId]);
  assert.equal(Number(remaining.rows[0].c), 0);
});

test('suspension : un compte suspendu ne peut ni se connecter ni garder sa session', async () => {
  const db = await freshDb();
  const registration = await registerUser(db, {
    email: 'suspendu@exemple.com',
    displayName: 'Compte Suspendu',
    password: STRONG_PASSWORD,
  });
  await consumeEmailToken(db, registration.verificationToken, 'verify_email');
  const session = await loginUser(db, { email: 'suspendu@exemple.com', password: STRONG_PASSWORD });
  await db.execute({ sql: "UPDATE users SET status = 'suspended' WHERE id = ?", args: [registration.userId] });
  assert.equal(await resolveSession(db, session.token), null);
  await assert.rejects(
    () => loginUser(db, { email: 'suspendu@exemple.com', password: STRONG_PASSWORD }),
    (error) => error instanceof AuthError && error.code === 'account_suspended'
  );
});

test('mot de passe oublié : lien à usage unique, anciennes sessions fermées, nouveau mot de passe actif', async () => {
  const db = await freshDb();
  const email = 'awa@example.com';
  const inscription = await registerUser(db, {
    email,
    displayName: 'Awa Koné',
    password: STRONG_PASSWORD,
  });
  await consumeEmailToken(db, inscription.verificationToken, 'verify_email');
  const session = await loginUser(db, { email, password: STRONG_PASSWORD });
  assert.ok(await resolveSession(db, session.token));

  // Le lien est lu sans être consommé : la page doit connaître l'adresse et les
  // paramètres de dérivation avant que le nouveau mot de passe soit choisi.
  const jeton = await createEmailToken(db, inscription.userId, 'reset_password');
  const lu = await lireJetonReset(db, jeton);
  assert.equal(lu?.userId, inscription.userId);
  assert.equal(lu?.email, email);
  assert.ok(await lireJetonReset(db, jeton), 'la lecture ne consomme pas le jeton');

  // Une clé dérivée invalide est refusée : le mot de passe reste celui d'avant.
  await assert.rejects(() =>
    reinitialiserMotDePasseClient(db, inscription.userId, {
      verifier: 'cle-trop-courte',
      salt: 'sel'.repeat(16),
      iterations: 210_000,
    })
  );

  const nouveauVerifier = randomBytes(32).toString('base64url');
  await reinitialiserMotDePasseClient(db, inscription.userId, {
    verifier: nouveauVerifier,
    salt: 'seldeflux'.repeat(4),
    iterations: 210_000,
  });

  // La réinitialisation ferme les sessions ouvertes : personne ne garde l'ancien accès.
  assert.equal(await resolveSession(db, session.token), null);

  // Le lien ne sert qu'une seule fois.
  const consomme = await consumeEmailToken(db, jeton, 'reset_password');
  assert.equal(consomme.userId, inscription.userId);
  await assert.rejects(() => consumeEmailToken(db, jeton, 'reset_password'));

  // L'ancien mot de passe ne passe plus ; la nouvelle clé dérivée, si.
  await assert.rejects(() => loginUser(db, { email, password: STRONG_PASSWORD }));
  const reconnecte = await loginUser(db, { email, verifier: nouveauVerifier });
  assert.equal(reconnecte.user.id, inscription.userId);
});

test('mot de passe oublié : un lien reçu puis abandonné ne modifie ni mot de passe ni session', async () => {
  const db = await freshDb();
  const inscription = await registerUser(db, {
    email: 'abandon@example.com',
    displayName: 'Lien Abandonné',
    password: STRONG_PASSWORD,
  });
  await consumeEmailToken(db, inscription.verificationToken, 'verify_email');
  const session = await loginUser(db, { email: inscription.email, password: STRONG_PASSWORD });
  const avant = await db.execute({
    sql: 'SELECT password_hash FROM users WHERE id = ?',
    args: [inscription.userId],
  });
  const sessionsAvant = await db.execute({
    sql: 'SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?',
    args: [inscription.userId],
  });
  const jeton = await createEmailToken(db, inscription.userId, 'reset_password');

  // Simule la page reçue puis fermée : lire le lien ne le consomme pas et ne
  // déclenche volontairement aucune mutation d’authentification.
  assert.ok(await lireJetonReset(db, jeton));
  const apres = await db.execute({
    sql: 'SELECT password_hash FROM users WHERE id = ?',
    args: [inscription.userId],
  });
  const sessionsApres = await db.execute({
    sql: 'SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?',
    args: [inscription.userId],
  });
  assert.equal(apres.rows[0].password_hash, avant.rows[0].password_hash);
  assert.equal(Number(sessionsApres.rows[0].n), Number(sessionsAvant.rows[0].n));
  assert.ok(await resolveSession(db, session.token), 'la session reste active tant que le nouveau mot de passe n’est pas validé');
  assert.ok(await lireJetonReset(db, jeton), 'le lien reste utilisable pendant son heure de validité');
});

test('mot de passe oublié : un lien expiré ne permet aucun changement', async () => {
  const db = await freshDb();
  const inscription = await registerUser(db, {
    email: 'expire@example.com',
    displayName: 'Lien Expiré',
    password: STRONG_PASSWORD,
  });
  const passe = Date.now() - 61 * 60 * 1000;
  const jeton = await createEmailToken(db, inscription.userId, 'reset_password', passe, 60 * 60 * 1000);
  assert.equal(await lireJetonReset(db, jeton), null);
  await assert.rejects(() => consumeEmailToken(db, jeton, 'reset_password'));
});

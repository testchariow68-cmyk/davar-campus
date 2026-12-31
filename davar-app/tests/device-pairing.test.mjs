/** Parcours métier des deux appareils et de l'appairage QR. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyAllMigrations } from './helpers/migrations.mjs';
import {
  AuthError,
  authorizePairingRequest,
  countActiveDeviceContexts,
  createPairingChallenge,
  createPairingRequestToken,
  claimPairingChallenge,
  consumeEmailToken,
  createSession,
  hashToken,
  loginUser,
  registerUser,
  revokeSession,
  verifyPairingRequestToken,
} from '../lib/server/auth-core.ts';

process.env.APP_ENV = 'development';
process.env.AUTH_PBKDF2_ITERATIONS = '10000';

const PASSWORD = 'Formation-Davar-2026!';

async function freshDb() {
  const file = join(mkdtempSync(join(tmpdir(), 'davar-pairing-')), 'test.db');
  const db = createClient({ url: pathToFileURL(file).href });
  await applyAllMigrations(db);
  return db;
}

async function verifiedUser(db, suffix = 'principal') {
  const registration = await registerUser(db, {
    email: `${suffix}@example.com`,
    displayName: 'Awa Koné',
    password: PASSWORD,
  });
  await consumeEmailToken(db, registration.verificationToken, 'verify_email');
  return registration;
}

async function firstSession(db, userId, key = 'device-a', now = 1_000) {
  return createSession(db, userId, now, undefined, {
    deviceKey: key,
    deviceName: key,
    browserName: 'Chrome',
    operatingSystem: 'Linux',
    mode: 'login',
  });
}

test('le QR inversé est signé, temporaire et doit être autorisé par la session du téléphone', async () => {
  const db = await freshDb();
  const user = await verifiedUser(db, 'qr-inverse');
  const first = await firstSession(db, user.userId, 'device-a', 50_000);
  const secret = 's'.repeat(32);
  const request = await createPairingRequestToken(50_000, secret);
  const verification = await verifyPairingRequestToken(request, 50_001, secret);
  assert.ok(verification);
  const altered = `${request[0] === 'A' ? 'B' : 'A'}${request.slice(1)}`;
  assert.equal(await verifyPairingRequestToken(altered, 50_001, secret), null, 'un jeton modifié est refusé');
  assert.equal(await verifyPairingRequestToken(request, 110_001, secret), null, 'un jeton expiré est refusé');

  const challenge = await authorizePairingRequest(
    db,
    request,
    user.userId,
    await hashToken(first.token),
    verification.createdAtMs,
    50_002
  );
  assert.ok(challenge, 'le téléphone connecté autorise le QR de l’ordinateur');
  const second = await claimPairingChallenge(db, request, { deviceKey: 'device-b' }, 50_003);
  assert.ok(second, 'l’ordinateur consomme ensuite le défi autorisé');
  assert.equal(await countActiveDeviceContexts(db, user.userId, 50_004), 2);
  assert.equal(
    await authorizePairingRequest(db, request, user.userId, await hashToken(first.token), verification.createdAtMs, 50_005),
    null,
    'le même QR ne peut pas être autorisé deux fois'
  );
  await db.close();
});

test('une nouvelle connexion directe exige un QR dès qu’un premier contexte existe', async () => {
  const db = await freshDb();
  const user = await verifiedUser(db, 'direct-neuf');
  await firstSession(db, user.userId, 'device-a', 1_000);

  await assert.rejects(
    () => loginUser(db, {
      email: user.email,
      password: PASSWORD,
      now: 1_001,
      deviceKey: 'device-b',
      deviceCookieWasPresented: false,
    }),
    (error) => error instanceof AuthError && error.code === 'device_pairing_required'
  );
  assert.equal(await countActiveDeviceContexts(db, user.userId, 1_002), 1);
  await db.close();
});

test('l’appairage QR ouvre le deuxième appareil mais jamais un troisième', async () => {
  const db = await freshDb();
  const user = await verifiedUser(db);
  const first = await firstSession(db, user.userId, 'device-a');

  const challenge = await createPairingChallenge(db, user.userId, await hashToken(first.token), 2_000);
  assert.ok(challenge, 'le premier appareil peut proposer un QR');
  const second = await claimPairingChallenge(db, challenge.token, {
    deviceKey: 'device-b',
    deviceName: 'device-b',
    browserName: 'Safari',
    operatingSystem: 'iOS',
  }, 2_001);
  assert.ok(second, 'le QR ajoute le deuxième appareil');
  assert.equal(await countActiveDeviceContexts(db, user.userId, 2_002), 2);

  await assert.rejects(
    () => loginUser(db, { email: user.email, password: PASSWORD, now: 2_003, deviceKey: 'device-c' }),
    (error) => error instanceof AuthError && error.code === 'device_limit_reached'
  );
  assert.equal(await createPairingChallenge(db, user.userId, await hashToken(first.token), 2_004), null);
  assert.equal(await createPairingChallenge(db, user.userId, await hashToken(second.token), 2_005), null);
  assert.equal(await countActiveDeviceContexts(db, user.userId, 2_006), 2);
  await db.close();
});

test('révoquer un appareil libère un emplacement et le QR redevient disponible', async () => {
  const db = await freshDb();
  const user = await verifiedUser(db, 'remplacement');
  const first = await firstSession(db, user.userId, 'device-a', 10_000);
  const challenge = await createPairingChallenge(db, user.userId, await hashToken(first.token), 10_001);
  const second = await claimPairingChallenge(db, challenge.token, { deviceKey: 'device-b' }, 10_002);
  assert.ok(second);
  await revokeSession(db, second.token);
  assert.equal(await countActiveDeviceContexts(db, user.userId, 10_003), 1);

  const replacementChallenge = await createPairingChallenge(db, user.userId, await hashToken(first.token), 10_004);
  assert.ok(replacementChallenge, 'le premier appareil peut remplacer l’appareil déconnecté');
  const replacement = await claimPairingChallenge(db, replacementChallenge.token, { deviceKey: 'device-c' }, 10_005);
  assert.ok(replacement);
  assert.equal(await countActiveDeviceContexts(db, user.userId, 10_006), 2);
  await db.close();
});

test('un QR expiré ou déjà utilisé ne consomme aucun nouvel emplacement', async () => {
  const db = await freshDb();
  const user = await verifiedUser(db, 'qr-unique');
  const first = await firstSession(db, user.userId, 'device-a', 20_000);

  const expired = await createPairingChallenge(db, user.userId, await hashToken(first.token), 20_001, 100);
  assert.ok(expired);
  assert.equal(await claimPairingChallenge(db, expired.token, { deviceKey: 'device-b' }, 20_102), null);
  assert.equal(await countActiveDeviceContexts(db, user.userId, 20_103), 1);

  const oneShot = await createPairingChallenge(db, user.userId, await hashToken(first.token), 20_104);
  assert.ok(oneShot);
  const added = await claimPairingChallenge(db, oneShot.token, { deviceKey: 'device-b' }, 20_105);
  assert.ok(added);
  await revokeSession(db, added.token);
  assert.equal(await claimPairingChallenge(db, oneShot.token, { deviceKey: 'device-c' }, 20_106), null);
  assert.equal(await countActiveDeviceContexts(db, user.userId, 20_107), 1);
  await db.close();
});

test('une authentification échouée ne consomme pas d’emplacement', async () => {
  const db = await freshDb();
  const user = await verifiedUser(db, 'echec');
  await assert.rejects(
    () => loginUser(db, { email: user.email, password: 'mauvais-mot-de-passe', now: 30_000, deviceKey: 'device-a' }),
    (error) => error instanceof AuthError && error.code === 'invalid_credentials'
  );
  assert.equal(await countActiveDeviceContexts(db, user.userId, 30_001), 0);
  const first = await loginUser(db, { email: user.email, password: PASSWORD, now: 30_002, deviceKey: 'device-a' });
  assert.ok(first.token);
  assert.equal(await countActiveDeviceContexts(db, user.userId, 30_003), 1);
  await db.close();
});

test('deux consommations QR simultanées ne créent jamais un troisième contexte', async () => {
  const db = await freshDb();
  const user = await verifiedUser(db, 'course');
  const first = await firstSession(db, user.userId, 'device-a', 40_000);
  const [challengeA, challengeB] = await Promise.all([
    createPairingChallenge(db, user.userId, await hashToken(first.token), 40_001),
    createPairingChallenge(db, user.userId, await hashToken(first.token), 40_001),
  ]);
  assert.ok(challengeA);
  assert.ok(challengeB);

  const claims = await Promise.all([
    claimPairingChallenge(db, challengeA.token, { deviceKey: 'device-b' }, 40_002),
    claimPairingChallenge(db, challengeB.token, { deviceKey: 'device-c' }, 40_002),
  ]);
  assert.equal(claims.filter(Boolean).length, 1, 'un seul QR concurrent doit gagner la seconde place');
  assert.equal(await countActiveDeviceContexts(db, user.userId, 40_003), 2);
  await db.close();
});

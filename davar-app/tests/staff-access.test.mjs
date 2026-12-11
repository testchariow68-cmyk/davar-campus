/** Vérification optionnelle d'un JWT Cloudflare Access, staff uniquement. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resetStaffAccessKeyCache, verifyStaffAccess } from '../lib/server/staff-access.ts';

function base64url(value) {
  return Buffer.from(value).toString('base64url');
}

async function tokenFor(privateKey, payload, kid = 'staff-key') {
  const header = { alg: 'RS256', typ: 'JWT', kid };
  const encodedHeader = base64url(JSON.stringify(header));
  const encodedPayload = base64url(JSON.stringify(payload));
  const input = `${encodedHeader}.${encodedPayload}`;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    new TextEncoder().encode(input)
  );
  return `${input}.${Buffer.from(signature).toString('base64url')}`;
}

function saveEnv() {
  return { team: process.env.CF_ACCESS_TEAM_DOMAIN, aud: process.env.CF_ACCESS_AUD };
}

function restoreEnv(before) {
  if (before.team === undefined) delete process.env.CF_ACCESS_TEAM_DOMAIN;
  else process.env.CF_ACCESS_TEAM_DOMAIN = before.team;
  if (before.aud === undefined) delete process.env.CF_ACCESS_AUD;
  else process.env.CF_ACCESS_AUD = before.aud;
  resetStaffAccessKeyCache();
}

test('Access absent : aucun étudiant ne reçoit une barrière supplémentaire', async () => {
  const before = saveEnv();
  delete process.env.CF_ACCESS_TEAM_DOMAIN;
  delete process.env.CF_ACCESS_AUD;
  resetStaffAccessKeyCache();
  let appels = 0;
  try {
    const resultat = await verifyStaffAccess(new Request('https://campus.exemple.ci/direction'), async () => {
      appels += 1;
      return new Response('{}');
    });
    assert.deepEqual(resultat, { required: false, ok: true });
    assert.equal(appels, 0);
  } finally {
    restoreEnv(before);
  }
});

test('Access staff : signature, audience, expiration et cache JWK sont vérifiés', async () => {
  const before = saveEnv();
  process.env.CF_ACCESS_TEAM_DOMAIN = 'team.exemple.cloudflareaccess.com';
  process.env.CF_ACCESS_AUD = 'aud-staff';
  resetStaffAccessKeyCache();
  const now = Date.UTC(2026, 9, 6, 12, 0, 0);
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  publicJwk.kid = 'staff-key';
  let appels = 0;
  const fetcher = async (url) => {
    appels += 1;
    assert.equal(url, 'https://team.exemple.cloudflareaccess.com/cdn-cgi/access/certs');
    return new Response(JSON.stringify({ keys: [publicJwk] }), { headers: { 'content-type': 'application/json' } });
  };
  try {
    const valid = await tokenFor(pair.privateKey, {
      aud: 'aud-staff',
      exp: Math.floor(now / 1000) + 120,
      iat: Math.floor(now / 1000),
      sub: 'staff-user',
      email: 'staff@example.com',
    });
    const request = new Request('https://campus.exemple.ci/direction', {
      headers: { 'Cf-Access-Jwt-Assertion': valid },
    });
    const first = await verifyStaffAccess(request, fetcher, now);
    const second = await verifyStaffAccess(request, fetcher, now + 1_000);
    assert.deepEqual(first, { required: true, ok: true, email: 'staff@example.com' });
    assert.deepEqual(second, { required: true, ok: true, email: 'staff@example.com' });
    assert.equal(appels, 1, 'les JWK sont mises en cache cinq minutes');

    const wrongAudience = await tokenFor(pair.privateKey, { aud: 'student-aud', exp: Math.floor(now / 1000) + 120, sub: 'x' });
    const wrong = await verifyStaffAccess(
      new Request('https://campus.exemple.ci/direction', { headers: { 'Cf-Access-Jwt-Assertion': wrongAudience } }),
      fetcher,
      now
    );
    assert.equal(wrong.ok, false);
    assert.equal(wrong.reason, 'audience');

    const expired = await tokenFor(pair.privateKey, { aud: 'aud-staff', exp: Math.floor(now / 1000) - 1, sub: 'x' });
    const late = await verifyStaffAccess(
      new Request('https://campus.exemple.ci/direction', { headers: { 'Cf-Access-Jwt-Assertion': expired } }),
      fetcher,
      now
    );
    assert.equal(late.ok, false);
    assert.equal(late.reason, 'expired');
  } finally {
    restoreEnv(before);
  }
});

test('le proxy limite explicitement Access à direction et ses API', () => {
  const source = readFileSync(new URL('../proxy.ts', import.meta.url), 'utf8');
  assert.match(source, /\/api\/direction\/:path\*/);
  assert.match(source, /staff_access_required/);
  assert.match(source, /startsWith\('\/direction\/'\)/);
  assert.doesNotMatch(source, /CF_ACCESS.*campus/);
});

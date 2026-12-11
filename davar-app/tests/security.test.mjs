/** Protections retenues pour DAVAR : anti-bot, honeypot et journal chaîné. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyAllMigrations } from './helpers/migrations.mjs';
import {
  appendSecurityEvent,
  honeypotField,
  protectSensitiveRequest,
  resetSecurityLogBudgets,
  verifySecurityChain,
  verifyTurnstile,
} from '../lib/server/security.ts';

function setEnv(values) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

async function database() {
  const file = join(mkdtempSync(join(tmpdir(), 'davar-security-')), 'security.db');
  const db = createClient({ url: pathToFileURL(file).href });
  await applyAllMigrations(db);
  return db;
}

test('les routes sensibles appellent réellement la porte de sécurité', () => {
  const routes = [
    '../app/api/auth/login/route.ts',
    '../app/api/auth/register/route.ts',
    '../app/api/auth/verifier-achat/route.ts',
    '../app/api/auth/resend-verification/route.ts',
    '../app/api/auth/mot-de-passe-oublie/route.ts',
    '../app/api/auth/reinitialiser/route.ts',
    '../app/api/payments/checkout/route.ts',
  ];
  for (const route of routes) {
    const source = readFileSync(new URL(route, import.meta.url), 'utf8');
    assert.match(source, /protectSensitiveRequest/);
  }
  assert.match(readFileSync(new URL('../components/LoginForm.tsx', import.meta.url), 'utf8'), /TurnstileWidget/);
  assert.match(readFileSync(new URL('../components/SignupForm.tsx', import.meta.url), 'utf8'), /security-honeypot/);
  assert.match(readFileSync(new URL('../components/campus/Commande.tsx', import.meta.url), 'utf8'), /TurnstileWidget/);
});

test('le champ honeypot est détecté sans exposer sa valeur', () => {
  assert.equal(honeypotField({ website: '' }), null);
  assert.equal(honeypotField({ company: 'automate.example' }), 'company');
  assert.equal(honeypotField({ website: 'secret-value' }), 'website');
});

test('le journal anti-bot est échantillonné sans relâcher le refus', async () => {
  resetSecurityLogBudgets();
  setEnv({ APP_ENV: 'development', NODE_ENV: 'test', TURNSTILE_REQUIRED: 'false' });
  const db = await database();
  try {
    const request = new Request('https://campus.exemple.ci/api/auth/register', {
      method: 'POST',
      headers: { 'cf-connecting-ip': '203.0.113.20' },
    });
    for (let index = 0; index < 8; index += 1) {
      const decision = await protectSensitiveRequest(db, request, { website: 'bot' }, 'auth.register');
      assert.deepEqual(decision, { ok: false, error: 'bot_detected', status: 403 });
    }
    const events = await db.execute('SELECT COUNT(*) AS count FROM security_events');
    assert.equal(Number(events.rows[0].count), 5, 'le journal garde un échantillon borné');
  } finally {
    resetSecurityLogBudgets();
    db.close();
  }
});

test('Turnstile accepte uniquement une validation serveur réussie et le bon hôte', async () => {
  setEnv({
    APP_ENV: 'production',
    NODE_ENV: 'production',
    TURNSTILE_SITE_KEY: 'site-test',
    TURNSTILE_SECRET_KEY: 'secret-test',
    TURNSTILE_ALLOWED_HOSTNAMES: 'campus.exemple.ci',
  });
  const request = new Request('https://campus.exemple.ci/api/auth/login', {
    method: 'POST',
    headers: { 'cf-connecting-ip': '203.0.113.10' },
  });
  let received;
  const accepted = await verifyTurnstile(request, 'jeton-test', async (url, init) => {
    received = { url, init };
    return new Response(JSON.stringify({ success: true, hostname: 'campus.exemple.ci' }), { status: 200 });
  });
  assert.deepEqual(accepted, { ok: true });
  assert.equal(received.url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
  assert.match(String(received.init.body), /secret=secret-test/);
  assert.match(String(received.init.body), /response=jeton-test/);
  assert.match(String(received.init.body), /remoteip=203.0.113.10/);

  const wrongHost = await verifyTurnstile(request, 'jeton-test', async () =>
    new Response(JSON.stringify({ success: true, hostname: 'autre.exemple.ci' }), { status: 200 })
  );
  assert.deepEqual(wrongHost, { ok: false, reason: 'failed' });

  const failed = await verifyTurnstile(request, 'jeton-test', async () =>
    new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), { status: 200 })
  );
  assert.deepEqual(failed, { ok: false, reason: 'failed' });
});

test('en production, Turnstile manquant ferme la route au lieu de la laisser ouverte', async () => {
  setEnv({
    APP_ENV: 'production',
    NODE_ENV: 'production',
    TURNSTILE_REQUIRED: 'true',
    TURNSTILE_SITE_KEY: undefined,
    TURNSTILE_SECRET_KEY: undefined,
  });
  const db = await database();
  try {
    const decision = await protectSensitiveRequest(
      db,
      new Request('https://campus.exemple.ci/api/auth/login', { method: 'POST' }),
      { email: 'personne@example.ci' },
      'auth.login'
    );
    assert.deepEqual(decision, { ok: false, error: 'security_not_configured', status: 503 });
    const chain = await verifySecurityChain(db);
    assert.deepEqual(chain, { valid: true, count: 1 });
    const event = await db.execute('SELECT event_type, source, subject_hash FROM security_events');
    assert.equal(event.rows[0].event_type, 'security_not_configured');
    assert.equal(event.rows[0].source, 'auth.login');
    assert.notEqual(event.rows[0].subject_hash, 'unknown');
  } finally {
    db.close();
  }
});

test('le honeypot refuse avant Turnstile et inscrit seulement le nom du champ', async () => {
  setEnv({ APP_ENV: 'development', NODE_ENV: 'test', TURNSTILE_REQUIRED: 'false' });
  const db = await database();
  try {
    const decision = await protectSensitiveRequest(
      db,
      new Request('https://campus.exemple.ci/api/auth/register', { method: 'POST' }),
      { website: 'ne-pas-journaliser', email: 'awa@example.ci' },
      'auth.register'
    );
    assert.deepEqual(decision, { ok: false, error: 'bot_detected', status: 403 });
    const stored = await db.execute('SELECT details_json FROM security_events');
    assert.equal(stored.rows[0].details_json, '{"field":"website"}');
    const chain = await verifySecurityChain(db);
    assert.deepEqual(chain, { valid: true, count: 1 });
  } finally {
    db.close();
  }
});

test('la chaîne de défense détecte une altération de détail', async () => {
  setEnv({ APP_ENV: 'development', NODE_ENV: 'test' });
  const db = await database();
  try {
    await appendSecurityEvent(db, {
      type: 'honeypot',
      severity: 'high',
      source: 'auth.login',
      subjectHash: 'a'.repeat(64),
      details: { field: 'website' },
    }, 1000);
    await appendSecurityEvent(db, {
      type: 'turnstile_failed',
      severity: 'warning',
      source: 'auth.register',
      subjectHash: 'b'.repeat(64),
      details: { reason: 'failed' },
    }, 2000);
    assert.deepEqual(await verifySecurityChain(db), { valid: true, count: 2 });
    await db.execute({ sql: 'UPDATE security_events SET details_json = ? WHERE sequence = 1', args: ['{"field":"changed"}'] });
    const altered = await verifySecurityChain(db);
    assert.equal(altered.valid, false);
    assert.equal(altered.reason, 'event_hash');
  } finally {
    db.close();
  }
});

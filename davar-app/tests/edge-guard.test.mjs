/** Rate limits de bord : coupure locale avant Turso et les fournisseurs externes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  declaredBodyLimitForPath,
  edgeRateLimit,
  isQuotaSensitivePath,
  resetEdgeRateLimits,
} from '../lib/server/edge-guard.ts';

function req(path, ip = '203.0.113.10') {
  return new Request(`https://campus.exemple.ci${path}`, {
    headers: { 'cf-connecting-ip': ip },
  });
}

test('les familles sensibles sont coupées avant les routes, pas le campus étudiant', () => {
  assert.equal(isQuotaSensitivePath('/api/auth/login'), true);
  assert.equal(isQuotaSensitivePath('/api/auth/params'), true);
  assert.equal(isQuotaSensitivePath('/api/payments/checkout'), true);
  assert.equal(isQuotaSensitivePath('/campus/checkout/t-1'), true);
  assert.equal(isQuotaSensitivePath('/api/campus/assistant'), true);
  assert.equal(isQuotaSensitivePath('/api/campus/transcrire'), true);
  assert.equal(isQuotaSensitivePath('/api/chariow/pulse'), true);
  assert.equal(isQuotaSensitivePath('/api/flutterwave/webhook'), true);
  assert.equal(isQuotaSensitivePath('/api/fedapay/webhook'), true);
  assert.equal(isQuotaSensitivePath('/campus'), false);
  assert.equal(isQuotaSensitivePath('/direction'), true);
  assert.equal(isQuotaSensitivePath('/api/direction/export'), true);
});

test('le plafond mémoire auth renvoie 429 sans aucune écriture ou requête externe', () => {
  const avant = process.env.EDGE_AUTH_REQUESTS_PER_MINUTE;
  process.env.EDGE_AUTH_REQUESTS_PER_MINUTE = '5';
  resetEdgeRateLimits();
  try {
    const maintenant = Date.now();
    for (let index = 0; index < 5; index += 1) {
      assert.equal(edgeRateLimit(req('/api/auth/login'), maintenant).allowed, true);
    }
    const refusee = edgeRateLimit(req('/api/auth/register'), maintenant);
    assert.equal(refusee.allowed, false, 'login et inscription partagent le même seau auth');
    assert.equal(refusee.limit, 5);
    assert.equal(refusee.retryAfterSeconds, 60);

    const autreAdresse = edgeRateLimit(req('/api/auth/login', '203.0.113.11'), maintenant);
    assert.equal(autreAdresse.allowed, true);
  } finally {
    if (avant === undefined) delete process.env.EDGE_AUTH_REQUESTS_PER_MINUTE;
    else process.env.EDGE_AUTH_REQUESTS_PER_MINUTE = avant;
    resetEdgeRateLimits();
  }
});

test('le budget staff est séparé et borné avant les API Direction', () => {
  const avant = process.env.EDGE_STAFF_REQUESTS_PER_MINUTE;
  process.env.EDGE_STAFF_REQUESTS_PER_MINUTE = '5';
  resetEdgeRateLimits();
  try {
    const maintenant = Date.now();
    for (let index = 0; index < 5; index += 1) edgeRateLimit(req('/api/direction/export'), maintenant);
    const refusee = edgeRateLimit(req('/direction'), maintenant);
    assert.equal(refusee.allowed, false);
    assert.equal(refusee.limit, 5);
  } finally {
    if (avant === undefined) delete process.env.EDGE_STAFF_REQUESTS_PER_MINUTE;
    else process.env.EDGE_STAFF_REQUESTS_PER_MINUTE = avant;
    resetEdgeRateLimits();
  }
});

test('les familles paiement et IA ont leurs propres budgets', () => {
  const avantPaiement = process.env.EDGE_PAYMENT_REQUESTS_PER_MINUTE;
  const avantAi = process.env.EDGE_AI_REQUESTS_PER_MINUTE;
  process.env.EDGE_PAYMENT_REQUESTS_PER_MINUTE = '5';
  process.env.EDGE_AI_REQUESTS_PER_MINUTE = '5';
  resetEdgeRateLimits();
  try {
    const maintenant = Date.now();
    for (let index = 0; index < 5; index += 1) edgeRateLimit(req('/campus/checkout/t-1'), maintenant);
    assert.equal(edgeRateLimit(req('/api/payments/checkout'), maintenant).allowed, false);
    assert.equal(edgeRateLimit(req('/api/campus/assistant'), maintenant).allowed, true, 'le seau IA est distinct');
    for (let index = 0; index < 4; index += 1) edgeRateLimit(req('/api/campus/transcrire'), maintenant);
    assert.equal(edgeRateLimit(req('/api/campus/transcrire'), maintenant).allowed, false);
  } finally {
    if (avantPaiement === undefined) delete process.env.EDGE_PAYMENT_REQUESTS_PER_MINUTE;
    else process.env.EDGE_PAYMENT_REQUESTS_PER_MINUTE = avantPaiement;
    if (avantAi === undefined) delete process.env.EDGE_AI_REQUESTS_PER_MINUTE;
    else process.env.EDGE_AI_REQUESTS_PER_MINUTE = avantAi;
    resetEdgeRateLimits();
  }
});

test('les webhooks sont bornés avant la vérification de signature', () => {
  const avant = process.env.EDGE_WEBHOOK_REQUESTS_PER_MINUTE;
  process.env.EDGE_WEBHOOK_REQUESTS_PER_MINUTE = '5';
  resetEdgeRateLimits();
  try {
    const maintenant = Date.now();
    for (let index = 0; index < 5; index += 1) edgeRateLimit(req('/api/chariow/pulse'), maintenant);
    const refusee = edgeRateLimit(req('/api/flutterwave/webhook'), maintenant);
    assert.equal(refusee.allowed, false);
    assert.equal(refusee.limit, 5);
  } finally {
    if (avant === undefined) delete process.env.EDGE_WEBHOOK_REQUESTS_PER_MINUTE;
    else process.env.EDGE_WEBHOOK_REQUESTS_PER_MINUTE = avant;
    resetEdgeRateLimits();
  }
});

test('les corps annoncés trop lourds sont rejetés avant lecture du flux', () => {
  assert.equal(declaredBodyLimitForPath('/api/campus/transcrire'), 8 * 1024 * 1024);
  assert.equal(declaredBodyLimitForPath('/api/campus/assistant'), 64 * 1024);
  assert.equal(declaredBodyLimitForPath('/api/chariow/pulse'), 64 * 1024);
  assert.equal(declaredBodyLimitForPath('/api/flutterwave/webhook'), 64 * 1024);
  assert.equal(declaredBodyLimitForPath('/api/fedapay/webhook'), 64 * 1024);
  assert.equal(declaredBodyLimitForPath('/api/auth/login'), 1024 * 1024);
  assert.equal(declaredBodyLimitForPath('/campus'), null);
  const fedapay = readFileSync(new URL('../app/api/fedapay/webhook/route.ts', import.meta.url), 'utf8');
  assert.match(fedapay, /readBoundedText/);
  assert.match(fedapay, /64 \* 1024/);
});

test('le proxy conserve le verrou cookie pour campus/direction', () => {
  const source = readFileSync(new URL('../proxy.ts', import.meta.url), 'utf8');
  assert.match(source, /davar_session/);
  assert.match(source, /destination\.pathname = '\/connexion'/);
  assert.match(source, /\/api\/campus\/assistant/);
  assert.match(source, /\/api\/campus\/transcrire/);
  assert.ok(source.indexOf('isQuotaSensitivePath(pathname)') < source.indexOf('verifyStaffAccess(request)'), 'le rate limit précède Access');
});

test('les réponses privées et les redirections médias ne sont pas mises en cache ou référencées', () => {
  const nextConfig = readFileSync(new URL('../next.config.ts', import.meta.url), 'utf8');
  assert.match(nextConfig, /X-Content-Type-Options/);
  assert.match(nextConfig, /X-Frame-Options/);
  assert.match(nextConfig, /private, no-store/);
  for (const route of [
    '../app/api/campus/ressource/[id]/route.ts',
    '../app/api/campus/piste/[id]/route.ts',
  ]) {
    const source = readFileSync(new URL(route, import.meta.url), 'utf8');
    assert.match(source, /Referrer-Policy.*no-referrer/);
    assert.match(source, /Cache-Control.*no-store/);
  }
});

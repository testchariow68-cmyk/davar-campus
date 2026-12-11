/**
 * Protections DAVAR réellement branchées — couche légère, sans service payant.
 *
 * Ce module ne copie pas les Workers du prototype : il fournit les contrôles
 * adaptés au chemin Next.js/Turso actuel.
 *
 * - couche 7 adaptée : honeypot + Turnstile sur les entrées d'authentification ;
 * - journal de défense : événements sans données personnelles, chaînés par
 *   SHA-256 dans Turso ;
 * - la preuve d'appareil reste WebAuthn (`passkeys.ts`), déjà vérifiée par défi,
 *   origine, RP ID et présence utilisateur.
 *
 * Workers AI, Durable Objects, Cloudflare Access étudiant, FHE et empreinte
 * silicium ne sont volontairement pas importés dans l'application publique.
 */
import type { Db } from './auth-core.ts';
import { clientIp } from './http.ts';

const te = new TextEncoder();
const TURNSTILE_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const GENESIS_HASH = '0'.repeat(64);
const SECURITY_LOG_WINDOW_MS = 60_000;
const SECURITY_LOG_LIMIT_PER_SUBJECT = 5;
const SECURITY_LOG_MAX_BUCKETS = 4096;
const securityLogBuckets = new Map<string, { windowStartedAt: number; attempts: number }>();

export type SecurityEventType =
  | 'honeypot'
  | 'turnstile_missing'
  | 'turnstile_failed'
  | 'turnstile_error'
  | 'security_not_configured'
  | 'passkey_failed';
export type SecuritySeverity = 'info' | 'warning' | 'high';

export type SecurityEventInput = {
  type: SecurityEventType;
  severity: SecuritySeverity;
  source: string;
  subjectHash?: string | null;
  details?: Record<string, unknown>;
};

export type SecurityFailureCode = 'bot_detected' | 'security_not_configured' | 'security_challenge_failed';
export type SecurityDecision =
  | { ok: true }
  | { ok: false; error: SecurityFailureCode; status: 403 | 503 };

function productionLike(): boolean {
  const environment = process.env.APP_ENV;
  if (environment === 'staging' || environment === 'production') return true;
  if (environment === 'development') return false;
  return process.env.NODE_ENV === 'production';
}

function booleanEnv(name: string): boolean | null {
  const value = process.env[name]?.trim().toLowerCase();
  if (!value) return null;
  if (value === '1' || value === 'true' || value === 'yes') return true;
  if (value === '0' || value === 'false' || value === 'no') return false;
  return null;
}

/** En production/staging, une clé absente ferme les routes sensibles. */
export function turnstileRequired(): boolean {
  return booleanEnv('TURNSTILE_REQUIRED') ?? productionLike();
}

/** La clé publique n'est jamais la clé secrète de validation. */
export function turnstileSiteKey(): string | null {
  const key = (process.env.TURNSTILE_SITE_KEY ?? '').trim();
  return key || null;
}

export function sensitiveSecurityConfig(): { turnstileSiteKey: string | null; turnstileRequired: boolean } {
  return { turnstileSiteKey: turnstileSiteKey(), turnstileRequired: turnstileRequired() };
}

const HONEYPOT_FIELDS = ['website', 'company', 'homepage', 'url'] as const;

/** Renvoie uniquement le nom du champ piégé : sa valeur ne doit jamais être loguée. */
export function honeypotField(body: Record<string, unknown>): string | null {
  for (const field of HONEYPOT_FIELDS) {
    const value = body[field];
    if (typeof value === 'string' && value.trim().length > 0) return field;
  }
  return null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', te.encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * L'adresse IP n'est jamais écrite telle quelle. Avec un secret configuré, le
 * résultat est un HMAC ; le repli de développement reste uniquement un alias
 * non réversible utile aux tests locaux.
 */
export async function securitySubjectHash(subject: string): Promise<string> {
  const secret = (process.env.SECURITY_EVENT_PEPPER ?? process.env.AUTH_PARAMS_SECRET ?? '').trim();
  if (secret.length >= 16) {
    const key = await crypto.subtle.importKey('raw', te.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const digest = await crypto.subtle.sign('HMAC', key, te.encode(`davar-security-subject:${subject}`));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  return sha256Hex(`davar-security-development:${subject}`);
}

function safeDetails(details: Record<string, unknown> | undefined): string {
  const normalized = Object.entries(details ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .reduce<Record<string, string | number | boolean>>((result, [key, value]) => {
      if (typeof value === 'string') result[key.slice(0, 40)] = value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
      else if (typeof value === 'number' && Number.isFinite(value)) result[key.slice(0, 40)] = value;
      else if (typeof value === 'boolean') result[key.slice(0, 40)] = value;
      return result;
    }, {});
  return JSON.stringify(normalized);
}

async function hashSecurityEvent(fields: {
  sequence: number;
  type: SecurityEventType;
  severity: SecuritySeverity;
  source: string;
  subjectHash: string | null;
  detailsJson: string;
  occurredAtMs: number;
  previousHash: string;
}): Promise<string> {
  // Tableau ordonné : évite les ambiguïtés de concaténation dans le hash chain.
  return sha256Hex(
    JSON.stringify([
      fields.sequence,
      fields.type,
      fields.severity,
      fields.source,
      fields.subjectHash,
      fields.detailsJson,
      fields.occurredAtMs,
      fields.previousHash,
    ])
  );
}

function integer(value: unknown): number {
  const parsed = typeof value === 'bigint' ? Number(value) : Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isRetryableUniqueError(error: unknown): boolean {
  return /unique|constraint|busy|locked/i.test(error instanceof Error ? error.message : String(error));
}

/**
 * Ajoute un événement au journal de défense. Une collision de séquence, rare
 * en cas de deux requêtes simultanées, est relue puis rejouée : la chaîne ne se
 * divise pas silencieusement.
 */
export async function appendSecurityEvent(
  db: Db,
  event: SecurityEventInput,
  occurredAtMs = Date.now()
): Promise<{ sequence: number; eventHash: string }> {
  const source = event.source.trim().slice(0, 80);
  if (!source) throw new Error('source de sécurité absente');
  const detailsJson = safeDetails(event.details);
  const subjectHash = event.subjectHash?.trim() || null;
  let dernierErreur: unknown;

  for (let tentative = 0; tentative < 4; tentative += 1) {
    const previous = await db.execute(
      'SELECT sequence, event_hash FROM security_events ORDER BY sequence DESC LIMIT 1'
    );
    const last = previous.rows[0];
    const sequence = integer(last?.sequence) + 1;
    const previousHash = text(last?.event_hash) || GENESIS_HASH;
    const eventHash = await hashSecurityEvent({
      sequence,
      type: event.type,
      severity: event.severity,
      source,
      subjectHash,
      detailsJson,
      occurredAtMs,
      previousHash,
    });

    try {
      await db.execute({
        sql: `INSERT INTO security_events(
                id, sequence, event_type, severity, source, subject_hash,
                details_json, occurred_at_ms, prev_hash, event_hash
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          `sec_${Date.now().toString(36)}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
          sequence,
          event.type,
          event.severity,
          source,
          subjectHash,
          detailsJson,
          occurredAtMs,
          previousHash,
          eventHash,
        ],
      });
      return { sequence, eventHash };
    } catch (error) {
      dernierErreur = error;
      if (!isRetryableUniqueError(error)) throw error;
    }
  }

  throw dernierErreur instanceof Error ? dernierErreur : new Error('journal de sécurité occupé');
}

export type SecurityChainCheck = { valid: true; count: number } | { valid: false; count: number; reason: string };

/** Vérification hors ligne de la chaîne, utilisée par les tests et les outils ops. */
export async function verifySecurityChain(db: Db): Promise<SecurityChainCheck> {
  const result = await db.execute(
    `SELECT sequence, event_type, severity, source, subject_hash, details_json,
            occurred_at_ms, prev_hash, event_hash
       FROM security_events ORDER BY sequence ASC`
  );
  let expectedSequence = 1;
  let previousHash = GENESIS_HASH;

  for (const row of result.rows) {
    const sequence = integer(row.sequence);
    const type = text(row.event_type) as SecurityEventType;
    const severity = text(row.severity) as SecuritySeverity;
    const source = text(row.source);
    const subjectHash = text(row.subject_hash) || null;
    const detailsJson = text(row.details_json);
    const occurredAtMs = integer(row.occurred_at_ms);
    const storedPreviousHash = text(row.prev_hash);
    const storedHash = text(row.event_hash);
    if (sequence !== expectedSequence) return { valid: false, count: expectedSequence - 1, reason: 'sequence' };
    if (storedPreviousHash !== previousHash)
      return { valid: false, count: expectedSequence - 1, reason: 'previous_hash' };
    const expectedHash = await hashSecurityEvent({
      sequence,
      type,
      severity,
      source,
      subjectHash,
      detailsJson,
      occurredAtMs,
      previousHash,
    });
    if (storedHash !== expectedHash) return { valid: false, count: expectedSequence - 1, reason: 'event_hash' };
    expectedSequence += 1;
    previousHash = storedHash;
  }
  return { valid: true, count: result.rows.length };
}

function allowSecurityLog(key: string, now = Date.now()): boolean {
  const current = securityLogBuckets.get(key);
  const entry = !current || now - current.windowStartedAt >= SECURITY_LOG_WINDOW_MS
    ? { windowStartedAt: now, attempts: 0 }
    : current;
  entry.attempts += 1;
  securityLogBuckets.set(key, entry);
  if (securityLogBuckets.size > SECURITY_LOG_MAX_BUCKETS) {
    for (const oldKey of securityLogBuckets.keys()) {
      securityLogBuckets.delete(oldKey);
      if (securityLogBuckets.size <= SECURITY_LOG_MAX_BUCKETS - 512) break;
    }
  }
  return entry.attempts <= SECURITY_LOG_LIMIT_PER_SUBJECT;
}

/** Réinitialisation locale pour les tests et une recette sans effet distant. */
export function resetSecurityLogBudgets(): void {
  securityLogBuckets.clear();
}

async function logSecurityFailure(
  db: Db,
  request: Request,
  event: SecurityEventInput
): Promise<void> {
  try {
    const subjectHash = event.subjectHash ?? (await securitySubjectHash(clientIp(request)));
    // Le refus reste appliqué même si un bot distribué tente de remplir Turso
    // avec des millions de lignes de journal. On garde un échantillon borné
    // par source, type et sujet dans chaque instance Worker.
    if (!allowSecurityLog(`${event.source}:${event.type}:${subjectHash}`)) return;
    await appendSecurityEvent(db, { ...event, subjectHash });
  } catch {
    // Le contrôle ne doit pas devenir une porte d'entrée si la journalisation
    // est momentanément indisponible. La requête sensible reste refusée.
  }
}

type TurnstileResult = { ok: true } | { ok: false; reason: 'missing' | 'failed' | 'error' | 'not_configured' };

/** Validation serveur officielle Turnstile, injectable dans les tests. */
export async function verifyTurnstile(
  request: Request,
  token: string,
  fetcher: typeof fetch = globalThis.fetch
): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  const siteKey = turnstileSiteKey();
  if (!secret || !siteKey) return { ok: false, reason: 'not_configured' };
  if (!token || token.length > 4096) return { ok: false, reason: 'missing' };

  const form = new URLSearchParams({ secret, response: token });
  const ip = clientIp(request);
  if (ip !== 'unknown') form.set('remoteip', ip);
  try {
    const response = await fetcher(TURNSTILE_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form,
    });
    if (!response.ok) return { ok: false, reason: 'error' };
    const payload = (await response.json()) as { success?: unknown; hostname?: unknown };
    if (payload.success !== true) return { ok: false, reason: 'failed' };

    const allowedHostnames = (process.env.TURNSTILE_ALLOWED_HOSTNAMES ?? '')
      .split(',')
      .map((hostname) => hostname.trim().toLowerCase())
      .filter(Boolean);
    if (allowedHostnames.length > 0) {
      const hostname = typeof payload.hostname === 'string' ? payload.hostname.toLowerCase() : '';
      if (!hostname || !allowedHostnames.includes(hostname)) return { ok: false, reason: 'failed' };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/**
 * Porte commune aux routes sensibles. Le serveur ne fait confiance ni au
 * honeypot ni à Turnstile seuls : il conserve les deux contrôles indépendants,
 * puis consigne tout refus dans la chaîne.
 */
export async function protectSensitiveRequest(
  db: Db,
  request: Request,
  body: Record<string, unknown>,
  source: string
): Promise<SecurityDecision> {
  const field = honeypotField(body);
  if (field) {
    await logSecurityFailure(db, request, {
      type: 'honeypot',
      severity: 'high',
      source,
      details: { field },
    });
    return { ok: false, error: 'bot_detected', status: 403 };
  }

  if (!turnstileRequired()) return { ok: true };

  const token = typeof body.turnstileToken === 'string'
    ? body.turnstileToken
    : typeof body['cf-turnstile-response'] === 'string'
      ? body['cf-turnstile-response']
      : '';
  const result = await verifyTurnstile(request, token);
  if (result.ok) return result;

  if (result.reason === 'not_configured') {
    await logSecurityFailure(db, request, {
      type: 'security_not_configured',
      severity: 'high',
      source,
      details: { control: 'turnstile' },
    });
    return { ok: false, error: 'security_not_configured', status: 503 };
  }

  await logSecurityFailure(db, request, {
    type: result.reason === 'error' ? 'turnstile_error' : result.reason === 'missing' ? 'turnstile_missing' : 'turnstile_failed',
    severity: 'warning',
    source,
    details: { reason: result.reason },
  });
  return { ok: false, error: 'security_challenge_failed', status: result.reason === 'error' ? 503 : 403 };
}

import {
  authorizePairingRequest,
  claimPairingChallenge,
  consumeRateLimit,
  countActiveDeviceContexts,
  createPairingChallenge,
  PAIRING_CHALLENGE_TTL_MS,
  createPairingRequestToken,
  hashToken,
  rateLimitKey,
  verifyPairingRequestToken,
} from '@/lib/server/auth-core';
import { currentSession, ensureDeviceCookie, setSessionCookie } from '@/lib/server/auth';
import { describeSessionDevice } from '@/lib/server/session-device';
import { clientIp, isSameOrigin, jsonNoStore, linkOrigin, readJsonBody } from '@/lib/server/http';
import { trackApiRequest } from '@/lib/server/quota';
import { openDb } from '@/lib/server/turso';

export const dynamic = 'force-dynamic';

const PAIRING_PATH = '/appairage';

/**
 * L’appareil qui affiche le QR interroge uniquement son propre défi. Le code
 * brut n’est jamais renvoyé : cette lecture sert à fermer automatiquement
 * l’interface dès que l’INSERT de la nouvelle session a réussi.
 */
export async function GET(request: Request) {
  await trackApiRequest();
  const url = new URL(request.url);
  const code = url.searchParams.get('code') ?? '';
  const mode = url.searchParams.get('mode') ?? '';

  // Dans le flux inversé, l’ordinateur ne possède pas encore de cookie. Le
  // jeton signé permet de distinguer un défi encore affiché d’un lien expiré,
  // sans révéler l’utilisateur ni créer une ligne de base avant l’accord du
  // téléphone connecté.
  if (mode === 'ordinateur') {
    const verification = await verifyPairingRequestToken(code);
    if (!verification) return jsonNoStore({ ok: true, status: 'expired' });
    const db = await openDb();
    const result = await db.execute({
      sql: `SELECT used_at_ms, claimed_session_hash, expires_at_ms
              FROM device_pairing_challenges
             WHERE token_hash = ?
             LIMIT 1`,
      args: [await hashToken(code)],
    });
    const row = result.rows[0];
    if (!row) return jsonNoStore({ ok: true, status: 'waiting', expiresAtMs: verification.expiresAtMs });
    const expiresAtMs = Number(row.expires_at_ms ?? 0);
    if (row.claimed_session_hash && row.used_at_ms) return jsonNoStore({ ok: true, status: 'consumed' });
    if (!expiresAtMs || expiresAtMs <= Date.now()) return jsonNoStore({ ok: true, status: 'expired' });
    return jsonNoStore({ ok: true, status: 'authorized', expiresAtMs });
  }

  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthorized' }, 401);
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(code)) return jsonNoStore({ error: 'pairing_invalid' }, 400);
  const result = await session.db.execute({
    sql: `SELECT used_at_ms, claimed_session_hash, expires_at_ms
            FROM device_pairing_challenges
           WHERE token_hash = ? AND source_session_hash = ? AND user_id = ?
           LIMIT 1`,
    args: [await hashToken(code), await hashToken(session.token), session.reel.id],
  });
  const row = result.rows[0];
  if (!row) return jsonNoStore({ error: 'pairing_invalid' }, 404);
  const expiresAtMs = Number(row.expires_at_ms ?? 0);
  if (row.claimed_session_hash && row.used_at_ms) return jsonNoStore({ ok: true, status: 'consumed' });
  if (!expiresAtMs || expiresAtMs <= Date.now()) return jsonNoStore({ ok: true, status: 'expired' });
  return jsonNoStore({ ok: true, status: 'pending' });
}

/**
 * Deux actions volontairement séparées :
 *  - generer : depuis l'appareil déjà connecté, produit un QR temporaire ;
 *  - utiliser : depuis le nouvel appareil, échange le QR à usage unique contre
 *    une session. Posséder le QR est l'autorisation explicite ; aucun User-Agent
 *    ne peut la remplacer.
 */
export async function POST(request: Request) {
  await trackApiRequest();
  if (!isSameOrigin(request)) return jsonNoStore({ error: 'origin_refused' }, 403);
  const body = await readJsonBody(request);
  if (!body) return jsonNoStore({ error: 'invalid_input' }, 400);
  const action = typeof body.action === 'string' ? body.action : '';

  if (action === 'demander') {
    // Appareil sans caméra arrière : il affiche lui-même un QR, sans connaître
    // l’utilisateur. Le premier appareil connecté donnera ensuite son accord.
    const now = Date.now();
    const database = await openDb();
    const limitBucket = await rateLimitKey('pairing.request.ip', clientIp(request));
    const limit = await consumeRateLimit(database, limitBucket, { limit: 12, windowMs: 15 * 60 * 1000, now });
    if (!limit.allowed) return jsonNoStore({ error: 'rate_limited', retryAfterSeconds: limit.retryAfterSeconds }, 429);
    const origin = linkOrigin(request);
    if (!origin) return jsonNoStore({ error: 'origin_not_configured' }, 503);
    let token: string;
    try {
      token = await createPairingRequestToken(now);
    } catch {
      return jsonNoStore({ error: 'unavailable' }, 503);
    }
    return jsonNoStore({
      ok: true,
      pairingUrl: `${origin}${PAIRING_PATH}?code=${encodeURIComponent(token)}&mode=autoriser`,
      expiresAtMs: now + PAIRING_CHALLENGE_TTL_MS,
    });
  }

  if (action === 'autoriser') {
    const session = await currentSession();
    if (!session) return jsonNoStore({ error: 'unauthorized' }, 401);
    const code = typeof body.code === 'string' ? body.code : '';
    const now = Date.now();
    const verification = await verifyPairingRequestToken(code, now);
    if (!verification) return jsonNoStore({ error: 'pairing_invalid' }, 400);
    const limitBucket = await rateLimitKey('pairing.authorize.user', session.reel.id);
    const limit = await consumeRateLimit(session.db, limitBucket, { limit: 12, windowMs: 15 * 60 * 1000, now });
    if (!limit.allowed) return jsonNoStore({ error: 'rate_limited', retryAfterSeconds: limit.retryAfterSeconds }, 429);
    if ((await countActiveDeviceContexts(session.db, session.reel.id, now)) >= 2)
      return jsonNoStore({ error: 'device_limit_reached' }, 409);
    const challenge = await authorizePairingRequest(
      session.db,
      code,
      session.reel.id,
      await hashToken(session.token),
      verification.createdAtMs,
      now
    );
    if (!challenge) {
      const remaining = await countActiveDeviceContexts(session.db, session.reel.id, now);
      return jsonNoStore(
        { error: remaining >= 2 ? 'device_limit_reached' : 'pairing_invalid' },
        remaining >= 2 ? 409 : 400
      );
    }
    return jsonNoStore({ ok: true, status: 'authorized', expiresAtMs: challenge.expiresAtMs });
  }

  if (action === 'annuler') {
    const session = await currentSession();
    if (!session) return jsonNoStore({ error: 'unauthorized' }, 401);
    const code = typeof body.code === 'string' ? body.code : '';
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(code)) return jsonNoStore({ error: 'pairing_invalid' }, 400);
    await session.db.execute({
      sql: `DELETE FROM device_pairing_challenges
             WHERE token_hash = ? AND source_session_hash = ? AND user_id = ? AND used_at_ms IS NULL`,
      args: [await hashToken(code), await hashToken(session.token), session.reel.id],
    });
    return jsonNoStore({ ok: true });
  }

  if (action === 'generer') {
    const session = await currentSession();
    if (!session) return jsonNoStore({ error: 'unauthorized' }, 401);
    const now = Date.now();
    const limitBucket = await rateLimitKey('pairing.generate.user', session.reel.id);
    const limit = await consumeRateLimit(session.db, limitBucket, { limit: 12, windowMs: 15 * 60 * 1000, now });
    if (!limit.allowed) return jsonNoStore({ error: 'rate_limited', retryAfterSeconds: limit.retryAfterSeconds }, 429);
    if ((await countActiveDeviceContexts(session.db, session.reel.id, now)) >= 2)
      return jsonNoStore({ error: 'device_limit_reached' }, 409);
    const origin = linkOrigin(request);
    if (!origin) return jsonNoStore({ error: 'origin_not_configured' }, 503);
    const challenge = await createPairingChallenge(
      session.db,
      session.reel.id,
      await hashToken(session.token),
      now
    );
    if (!challenge) return jsonNoStore({ error: 'device_limit_reached' }, 409);
    const pairingUrl = `${origin}${PAIRING_PATH}?code=${encodeURIComponent(challenge.token)}`;
    return jsonNoStore({
      ok: true,
      pairingUrl,
      expiresAtMs: challenge.expiresAtMs,
    });
  }

  if (action === 'utiliser') {
    const code = typeof body.code === 'string' ? body.code : '';
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(code)) return jsonNoStore({ error: 'pairing_invalid' }, 400);
    const db = (await currentSession())?.db;
    // Le nouvel appareil n'a normalement pas encore de session : il doit tout
    // de même recevoir le même client Turso que les autres routes.
    const database = db ?? (await openDb());
    const now = Date.now();
    const limitBucket = await rateLimitKey('pairing.consume.ip', clientIp(request));
    const limit = await consumeRateLimit(database, limitBucket, { limit: 20, windowMs: 15 * 60 * 1000, now });
    if (!limit.allowed) return jsonNoStore({ error: 'rate_limited', retryAfterSeconds: limit.retryAfterSeconds }, 429);

    // Refus précoce quand la capacité est déjà pleine. L'échange atomique
    // refait le même contrôle pour couvrir l'arrivée simultanée d'une autre
    // authentification ou d'un autre appairage.
    const challengeUser = await database.execute({
      sql: `SELECT user_id FROM device_pairing_challenges
             WHERE token_hash = ? AND used_at_ms IS NULL AND expires_at_ms > ?`,
      args: [await hashToken(code), now],
    });
    const userId = challengeUser.rows[0]?.user_id;
    if (typeof userId !== 'string') return jsonNoStore({ error: 'pairing_invalid' }, 400);
    if ((await countActiveDeviceContexts(database, userId, now)) >= 2)
      return jsonNoStore({ error: 'device_limit_reached' }, 409);

    const device = await ensureDeviceCookie();
    const description = describeSessionDevice(request.headers.get('user-agent') ?? '');
    const claimed = await claimPairingChallenge(database, code, {
      deviceKey: device,
      deviceName: description.name,
      browserName: description.browser,
      operatingSystem: description.operatingSystem,
      contextKind: description.kind,
    }, now);
    if (!claimed) {
      const remaining = await countActiveDeviceContexts(database, userId, now);
      return jsonNoStore(
        { error: remaining >= 2 ? 'device_limit_reached' : 'pairing_invalid' },
        remaining >= 2 ? 409 : 400
      );
    }
    await setSessionCookie(claimed.token, claimed.expiresAtMs);
    const account = await database.execute({
      sql: 'SELECT display_name, role FROM users WHERE id = ? LIMIT 1',
      args: [claimed.userId],
    });
    const role = account.rows[0]?.role;
    if (role !== 'student' && role !== 'staff' && role !== 'admin') {
      // Le schéma impose déjà ces trois valeurs ; ce garde-fou évite malgré
      // tout de renvoyer au client un rôle qui ouvrirait un accès ambigu.
      return jsonNoStore({ error: 'unavailable' }, 503);
    }
    return jsonNoStore({
      ok: true,
      displayName: String(account.rows[0]?.display_name ?? ''),
      role,
    });
  }

  return jsonNoStore({ error: 'action_inconnue' }, 400);
}

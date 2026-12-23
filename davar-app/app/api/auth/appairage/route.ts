import {
  claimPairingChallenge,
  consumeRateLimit,
  countActiveDeviceContexts,
  createPairingChallenge,
  hashToken,
  rateLimitKey,
} from '@/lib/server/auth-core';
import { currentSession, ensureDeviceCookie, setSessionCookie } from '@/lib/server/auth';
import { describeSessionDevice } from '@/lib/server/session-device';
import { clientIp, isSameOrigin, jsonNoStore, linkOrigin, readJsonBody } from '@/lib/server/http';
import { trackApiRequest } from '@/lib/server/quota';
import { openDb } from '@/lib/server/turso';

export const dynamic = 'force-dynamic';

const PAIRING_PATH = '/appairage';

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
    return jsonNoStore({
      ok: true,
      displayName: String(account.rows[0]?.display_name ?? ''),
      role: String(account.rows[0]?.role ?? 'student'),
    });
  }

  return jsonNoStore({ error: 'action_inconnue' }, 400);
}

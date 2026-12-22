import {
  AuthError,
  httpStatusForAuthError,
  listActiveDevices,
  MAX_ACTIVE_DEVICES,
  revokeDevice,
} from '@/lib/server/auth-core';
import { currentSession } from '@/lib/server/auth';
import { isSameOrigin, jsonNoStore, readJsonBody } from '@/lib/server/http';
import { trackApiRequest } from '@/lib/server/quota';

export const dynamic = 'force-dynamic';

/**
 * Gestion explicite des deux appareils autorisés. Une personne déjà connectée
 * peut fermer toutes les sessions d'un ancien appareil, puis retenter depuis
 * celui-ci. Le cookie d'appareil n'est jamais renvoyé par cette API.
 */
export async function GET() {
  await trackApiRequest();
  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthorized' }, 401);
  try {
    const appareils = await listActiveDevices(session.db, session.reel.id, session.token);
    return jsonNoStore({ ok: true, max: MAX_ACTIVE_DEVICES, appareils });
  } catch {
    return jsonNoStore({ error: 'unavailable' }, 503);
  }
}

export async function POST(request: Request) {
  await trackApiRequest();
  if (!isSameOrigin(request)) return jsonNoStore({ error: 'origin_refused' }, 403);
  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthorized' }, 401);
  const body = await readJsonBody(request);
  const action = typeof body?.action === 'string' ? body.action : '';
  const deviceId = typeof body?.deviceId === 'string' ? body.deviceId : '';
  if (action !== 'revoquer') return jsonNoStore({ error: 'invalid_input' }, 400);

  try {
    const sessions = await revokeDevice(session.db, session.reel.id, deviceId, session.token);
    return jsonNoStore({ ok: true, sessions });
  } catch (error) {
    if (error instanceof AuthError)
      return jsonNoStore({ error: error.code }, httpStatusForAuthError(error.code));
    return jsonNoStore({ error: 'unavailable' }, 503);
  }
}

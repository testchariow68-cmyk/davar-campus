import { currentSession } from '@/lib/server/auth';
import { hashToken } from '@/lib/server/auth-core';
import { isSameOrigin, jsonNoStore, readJsonBody } from '@/lib/server/http';
import { openDb } from '@/lib/server/turso';
import { trackApiRequest } from '@/lib/server/quota';

export const dynamic = 'force-dynamic';

/**
 * Liste et révocation des sessions du compte. Les libellés décrivent un
 * contexte de navigation ; ils ne constituent pas une identification physique.
 */
export async function GET() {
  await trackApiRequest();
  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthorized' }, 401);
  const db = await openDb();
  const currentHash = await hashToken(session.token);
  const result = await db.execute({
    sql: `SELECT token_hash, created_at_ms, last_seen_at_ms, expires_at_ms,
                 device_name, browser_name, os_name, context_kind
            FROM sessions
           WHERE user_id = ? AND expires_at_ms > ?
           ORDER BY last_seen_at_ms DESC, created_at_ms DESC`,
    args: [session.reel.id, Date.now()],
  });
  return jsonNoStore({
    ok: true,
    sessions: result.rows.map((row) => ({
      id: String(row.token_hash ?? ''),
      createdAtMs: Number(row.created_at_ms ?? 0),
      lastSeenAtMs: Number(row.last_seen_at_ms ?? row.created_at_ms ?? 0),
      expiresAtMs: Number(row.expires_at_ms ?? 0),
      name: String(row.device_name ?? 'Navigateur non identifié'),
      browser: String(row.browser_name ?? ''),
      operatingSystem: String(row.os_name ?? ''),
      kind: String(row.context_kind ?? 'browser'),
      current: String(row.token_hash ?? '') === currentHash,
    })),
  });
}

export async function DELETE(request: Request) {
  await trackApiRequest();
  if (!isSameOrigin(request)) return jsonNoStore({ error: 'origin_refused' }, 403);
  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthorized' }, 401);
  const db = await openDb();
  const body = await readJsonBody(request);
  const reference = typeof body?.sessionId === 'string' ? body.sessionId : '';
  if (!/^[a-f0-9]{64}$/i.test(reference)) return jsonNoStore({ error: 'invalid_input' }, 400);
  const currentHash = await hashToken(session.token);
  if (reference.toLowerCase() === currentHash) return jsonNoStore({ error: 'current_session' }, 400);
  await db.execute({
    sql: 'DELETE FROM sessions WHERE token_hash = ? AND user_id = ? AND token_hash <> ?',
    args: [reference.toLowerCase(), session.reel.id, currentHash],
  });
  return jsonNoStore({ ok: true });
}

import { countActiveDeviceContexts, hashToken } from '@/lib/server/auth-core';
import { currentSession } from '@/lib/server/auth';
import { isSameOrigin, jsonNoStore, readJsonBody } from '@/lib/server/http';
import { trackApiRequest } from '@/lib/server/quota';

export const dynamic = 'force-dynamic';

type DeviceRow = {
  token_hash: unknown;
  device_hash: unknown;
  created_at_ms: unknown;
  last_seen_at_ms: unknown;
  expires_at_ms: unknown;
  device_name: unknown;
  browser_name: unknown;
  os_name: unknown;
  context_kind: unknown;
};

/**
 * Inventaire et révocation des appareils du compte. Les métadonnées décrivent
 * un contexte de navigation ; elles ne constituent pas une identification physique.
 * Le terme `sessions` reste interne à l’API pour préserver la mécanique serveur.
 */
export async function GET() {
  await trackApiRequest();
  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthorized' }, 401);
  const now = Date.now();
  const currentHash = await hashToken(session.token);
  const result = await session.db.execute({
    sql: `SELECT token_hash, device_hash, created_at_ms, last_seen_at_ms, expires_at_ms,
                 device_name, browser_name, os_name, context_kind
            FROM sessions
           WHERE user_id = ? AND expires_at_ms > ?
           ORDER BY last_seen_at_ms DESC, created_at_ms DESC`,
    args: [session.reel.id, now],
  });

  // Plusieurs sessions peuvent appartenir au même contexte opaque. L'interface
  // doit bien afficher des appareils, pas gonfler le compteur avec ces sessions.
  const grouped = new Map<string, DeviceRow[]>();
  for (const raw of result.rows as DeviceRow[]) {
    const key = typeof raw.device_hash === 'string' && raw.device_hash
      ? `device:${raw.device_hash}`
      : 'legacy-device';
    const rows = grouped.get(key) ?? [];
    rows.push(raw);
    grouped.set(key, rows);
  }

  const devices = [...grouped.values()].map((rows) => {
    const selected = rows.find((row) => String(row.token_hash ?? '') === currentHash) ?? rows[0];
    const current = rows.some((row) => String(row.token_hash ?? '') === currentHash);
    const createdAtMs = Math.min(...rows.map((row) => Number(row.created_at_ms ?? now)));
    const lastSeenAtMs = Math.max(...rows.map((row) => Number(row.last_seen_at_ms ?? row.created_at_ms ?? now)));
    return {
      id: String(selected.token_hash ?? ''),
      createdAtMs,
      lastSeenAtMs,
      expiresAtMs: Number(selected.expires_at_ms ?? 0),
      name: String(selected.device_name ?? 'Navigateur non identifié'),
      browser: String(selected.browser_name ?? ''),
      operatingSystem: String(selected.os_name ?? ''),
      kind: String(selected.context_kind ?? 'browser'),
      current,
    };
  }).sort((a, b) => Number(b.current) - Number(a.current) || b.lastSeenAtMs - a.lastSeenAtMs);

  const deviceCount = await countActiveDeviceContexts(session.db, session.reel.id, now);
  return jsonNoStore({
    ok: true,
    devices,
    // Compatibilité de lecture pour un ancien client : la nouvelle interface
    // consomme `devices`, mais l'API historique ne casse pas brutalement.
    sessions: devices,
    deviceCount,
    maxDevices: 2,
    canGeneratePairing: deviceCount < 2,
  });
}

export async function DELETE(request: Request) {
  await trackApiRequest();
  if (!isSameOrigin(request)) return jsonNoStore({ error: 'origin_refused' }, 403);
  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthorized' }, 401);
  const body = await readJsonBody(request);
  const reference = typeof body?.sessionId === 'string' ? body.sessionId.toLowerCase() : '';
  if (!/^[a-f0-9]{64}$/.test(reference)) return jsonNoStore({ error: 'invalid_input' }, 400);
  const currentHash = await hashToken(session.token);
  if (reference === currentHash) return jsonNoStore({ error: 'current_session' }, 400);

  const target = await session.db.execute({
    sql: `SELECT device_hash FROM sessions WHERE token_hash = ? AND user_id = ? AND expires_at_ms > ? LIMIT 1`,
    args: [reference, session.reel.id, Date.now()],
  });
  const targetHash = target.rows[0]?.device_hash;
  if (typeof targetHash === 'string' && targetHash) {
    const current = await session.db.execute({
      sql: 'SELECT device_hash FROM sessions WHERE token_hash = ? AND user_id = ? LIMIT 1',
      args: [currentHash, session.reel.id],
    });
    if (String(current.rows[0]?.device_hash ?? '') === targetHash)
      return jsonNoStore({ error: 'current_device' }, 400);
    await session.db.execute({
      sql: 'DELETE FROM sessions WHERE user_id = ? AND device_hash = ?',
      args: [session.reel.id, targetHash],
    });
  } else {
    // Les lignes historiques sans empreinte ne doivent jamais permettre de
    // supprimer le contexte courant par effet de bord ; on ne retire que la
    // ligne explicitement ciblée.
    await session.db.execute({
      sql: 'DELETE FROM sessions WHERE token_hash = ? AND user_id = ? AND token_hash <> ?',
      args: [reference, session.reel.id, currentHash],
    });
  }
  // Un QR généré avant la révocation ne doit pas réouvrir un emplacement que
  // l’utilisateur vient de libérer. Le prochain QR est donc toujours généré
  // explicitement depuis l’inventaire restant.
  await session.db.execute({
    sql: 'DELETE FROM device_pairing_challenges WHERE user_id = ? AND used_at_ms IS NULL',
    args: [session.reel.id],
  });
  return jsonNoStore({ ok: true });
}

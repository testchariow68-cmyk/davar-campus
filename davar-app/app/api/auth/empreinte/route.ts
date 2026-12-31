/**
 * EMPREINTE DIGITALE — les quatre portes de la connexion sans mot de passe.
 *
 *   etat                 → l'interrupteur est-il activé, et combien de clés sont enregistrées
 *   defi-enregistrement  → tire un défi et dit à l'appareil quoi enregistrer
 *   enregistrer          → vérifie la réponse et garde la clé publique
 *   defi-connexion       → tire un défi, sans dire qui l'on est
 *   connexion            → vérifie la signature et ouvre la session
 *   desactiver           → retire les clés : l'empreinte ne reconnecte plus
 *
 * Aucune de ces portes ne reçoit une donnée biométrique : elles ne voient
 * jamais qu'une signature et une clé publique.
 */
import { AuthError, countActiveDeviceContexts, createSession, httpStatusForAuthError, type Db } from '@/lib/server/auth-core';
import { currentSession, ensureDeviceCookie, readDeviceCookie, setSessionCookie } from '@/lib/server/auth';
import { describeSessionDevice } from '@/lib/server/session-device';
import { isSameOrigin, jsonNoStore, linkOrigin, readJsonBody } from '@/lib/server/http';
import { openDb } from '@/lib/server/turso';
import { trackApiRequest } from '@/lib/server/quota';
import {
  desactiver,
  enregistrer,
  etatEmpreinte,
  preparerConnexion,
  preparerEnregistrement,
  verifierConnexion,
} from '@/lib/server/passkeys';

export const dynamic = 'force-dynamic';

/**
 * L'adresse publique est l'identité du site pour l'appareil. En production,
 * `APP_PUBLIC_ORIGIN` est obligatoire : on ne dérive jamais une identité
 * WebAuthn d'une adresse interne de proxy.
 */
function origine(request: Request): string | null {
  return linkOrigin(request);
}

function rpId(request: Request): string | null {
  const originePublique = origine(request);
  return originePublique ? new URL(originePublique).hostname : null;
}

export async function POST(request: Request) {
  await trackApiRequest();
  if (!isSameOrigin(request)) return jsonNoStore({ error: 'origin_refused' }, 403);
  const body = await readJsonBody(request);
  if (!body) return jsonNoStore({ error: 'invalid_input' }, 400);
  const action = String(body.action ?? '');
  const originePublique = origine(request);
  const identiteSite = rpId(request);
  if (['defi-connexion', 'connexion', 'defi-enregistrement', 'enregistrer'].includes(action) && (!originePublique || !identiteSite)) {
    return jsonNoStore({ error: 'origin_not_configured' }, 503);
  }
  const db: Db = await openDb();

  // Se connecter, c'est justement ne PAS avoir de session : cette action est
  // la seule qui s'ouvre sans être déjà entré.
  if (action === 'defi-connexion') {
    const { defiId, options } = await preparerConnexion(db, identiteSite!);
    return jsonNoStore({ ok: true, defiId, options });
  }

  if (action === 'connexion') {
    const defiId = String(body.defiId ?? '');
    const reponse = (body.reponse ?? {}) as Parameters<typeof verifierConnexion>[2];
    const userId = await verifierConnexion(db, defiId, reponse, identiteSite!, originePublique!);
    if (!userId) return jsonNoStore({ error: 'empreinte_refusee' }, 401);
    const deviceCookie = await readDeviceCookie();
    if (!deviceCookie && (await countActiveDeviceContexts(db, userId, Date.now())) > 0) {
      return jsonNoStore({ error: 'device_pairing_required' }, 409);
    }
    const device = deviceCookie ?? (await ensureDeviceCookie());
    const description = describeSessionDevice(request.headers.get('user-agent') ?? '');
    try {
      const session = await createSession(db, userId, Date.now(), undefined, {
        deviceKey: device,
        deviceName: description.name,
        browserName: description.browser,
        operatingSystem: description.operatingSystem,
        contextKind: description.kind,
        mode: 'login',
      });
      await setSessionCookie(session.token, session.expiresAtMs);
      const compte = await db.execute({ sql: 'SELECT role FROM users WHERE id = ? LIMIT 1', args: [userId] });
      return jsonNoStore({ ok: true, role: String(compte.rows[0]?.role ?? 'student') });
    } catch (error) {
      if (error instanceof AuthError)
        return jsonNoStore({ error: error.code, retryAfterSeconds: error.retryAfterSeconds }, httpStatusForAuthError(error.code));
      return jsonNoStore({ error: 'unavailable' }, 503);
    }
  }

  // Tout le reste demande une session : on ne touche qu'à SA propre empreinte.
  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthorized' }, 401);
  const utilisateur = { id: session.reel.id, email: session.reel.email, displayName: session.reel.displayName };

  if (action === 'etat') {
    return jsonNoStore({ ok: true, ...(await etatEmpreinte(db, utilisateur.id)) });
  }

  if (action === 'defi-enregistrement') {
    const { defiId, options } = await preparerEnregistrement(db, utilisateur, identiteSite!);
    return jsonNoStore({ ok: true, defiId, options });
  }

  if (action === 'enregistrer') {
    const defiId = String(body.defiId ?? '');
    const reponse = (body.reponse ?? {}) as Parameters<typeof enregistrer>[3];
    const resultat = await enregistrer(db, utilisateur, defiId, reponse, identiteSite!, originePublique!);
    if (!resultat.ok) return jsonNoStore({ error: resultat.erreur }, 400);
    return jsonNoStore({ ok: true, appareils: resultat.appareils });
  }

  if (action === 'desactiver') {
    await desactiver(db, utilisateur.id);
    return jsonNoStore({ ok: true, active: false, appareils: 0 });
  }

  return jsonNoStore({ error: 'action_inconnue' }, 400);
}

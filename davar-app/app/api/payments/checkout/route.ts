import { currentSession } from '@/lib/server/auth';
import { AuthError, consumeRateLimit, normalizeEmail, rateLimitKey, validateDisplayName } from '@/lib/server/auth-core';
import { lireFormationPubliee } from '@/lib/server/campus';
import { isSameOrigin, jsonNoStore, linkOrigin, readJsonBody, clientIp } from '@/lib/server/http';
import { trackApiRequest } from '@/lib/server/quota';
import {
  attribuerApresPaiement,
  creerIntention,
  ouvrirPaiementFedaPay,
  marquerIntentionEchec,
  voiePaiement,
} from '@/lib/server/paiement';
import { openDb } from '@/lib/server/turso';
import { protectSensitiveRequest } from '@/lib/server/security';

export const dynamic = 'force-dynamic';

/**
 * CHECKOUT PUBLIC DAVAR.
 *
 * Cette route accepte deux situations :
 *   - un compte connecté : l'achat est rattaché à ce compte ;
 *   - un visiteur : l'adresse et le nom servent à créer/activer le compte
 *     après confirmation FedaPay.
 *
 * Dans les deux cas, la formation et le montant viennent exclusivement de la
 * lecture serveur du catalogue. Le navigateur ne reçoit qu'une clé publique et
 * un identifiant de transaction FedaPay ; aucune donnée de carte ou de mobile
 * ne passe par DAVAR.
 */
export async function POST(request: Request) {
  await trackApiRequest();
  if (!isSameOrigin(request)) return jsonNoStore({ error: 'origin_refused' }, 403);

  const session = await currentSession();
  const db = session?.db ?? (await openDb());
  const body = await readJsonBody(request);
  if (!body) return jsonNoStore({ error: 'invalid_input' }, 400);

  const security = await protectSensitiveRequest(db, request, body, 'payments.checkout');
  if (!security.ok) return jsonNoStore({ error: security.error }, security.status);

  if (session?.vueTest) return jsonNoStore({ error: 'paiement_indisponible_en_vue_test' }, 403);

  const trainingId = typeof body.trainingId === 'string' ? body.trainingId.trim() : '';
  if (!trainingId || trainingId.length > 120) return jsonNoStore({ error: 'invalid_input' }, 400);
  if ((await voiePaiement(db)) === null) return jsonNoStore({ error: 'paiement_non_configure' }, 503);

  const formation = await lireFormationPubliee(db, trainingId);
  if (!formation) return jsonNoStore({ error: 'introuvable' }, 404);

  let userId: string | null = null;
  let email: string;
  let nom: string;
  if (session?.reel) {
    userId = session.reel.id;
    email = session.reel.email;
    nom = session.reel.displayName;
  } else {
    try {
      email = normalizeEmail(body.email);
      nom = validateDisplayName(body.name);
    } catch (error) {
      if (error instanceof AuthError && error.code === 'invalid_input') return jsonNoStore({ error: 'invalide' }, 400);
      return jsonNoStore({ error: 'invalid_input' }, 400);
    }
  }

  const ipVerdict = await consumeRateLimit(
    db,
    await rateLimitKey('payment.checkout.ip', clientIp(request)),
    { limit: 12, windowMs: 60 * 60 * 1000 }
  );
  if (!ipVerdict.allowed)
    return jsonNoStore({ error: 'rate_limited', retryAfterSeconds: ipVerdict.retryAfterSeconds }, 429);

  const emailVerdict = await consumeRateLimit(
    db,
    await rateLimitKey('payment.checkout.email', email),
    { limit: 6, windowMs: 60 * 60 * 1000 }
  );
  if (!emailVerdict.allowed)
    return jsonNoStore({ error: 'rate_limited', retryAfterSeconds: emailVerdict.retryAfterSeconds }, 429);

  const deja = await db.execute({
    sql: `SELECT 1 FROM enrollments e
          LEFT JOIN users u ON u.id = e.user_id
          WHERE e.training_id = ? AND (e.user_id = ? OR u.email_normalized = ?)
          LIMIT 1`,
    args: [trainingId, userId, email],
  });
  if (deja.rows.length > 0) return jsonNoStore({ error: 'deja_acquise' }, 409);

  const intentionId = await creerIntention(db, {
    userId,
    trainingId,
    montantCfa: formation.prixCfa,
    devise: 'XOF',
    provider: 'fedapay',
    buyerEmail: email,
    buyerDisplayName: nom,
  });

  const origine = linkOrigin(request);
  if (!origine) {
    await marquerIntentionEchec(db, intentionId);
    return jsonNoStore({ error: 'origin_not_configured' }, 503);
  }

  const ouverture = await ouvrirPaiementFedaPay(db, {
    reference: intentionId,
    montantCfa: formation.prixCfa,
    devise: 'XOF',
    email,
    nom,
    trainingId,
    titreFormation: formation.title,
    retourUrl: `${origine}/achat/${encodeURIComponent(trainingId)}`,
  });

  if (!ouverture.ok) {
    await marquerIntentionEchec(db, intentionId).catch(() => null);
    return jsonNoStore({ error: ouverture.erreur }, 502);
  }

  return jsonNoStore({
    ok: true,
    provider: 'fedapay',
    transactionId: ouverture.transactionId,
    publicKey: ouverture.publicKey,
    environment: ouverture.environnement,
    reference: ouverture.reference,
  });
}

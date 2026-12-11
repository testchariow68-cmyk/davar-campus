import { currentSession } from '@/lib/server/auth';
import { consumeRateLimit, rateLimitKey } from '@/lib/server/auth-core';
import { lireFormationPubliee } from '@/lib/server/campus';
import { isSameOrigin, jsonNoStore, readJsonBody } from '@/lib/server/http';
import { trackApiRequest } from '@/lib/server/quota';
import { paysParNom, telephoneValidePourPays } from '@/lib/countries';
import { creerIntention, ouvrirPaiementFlutterwave, voiePaiement } from '@/lib/server/paiement';
import { lireProfil } from '@/lib/server/profil';
import { protectSensitiveRequest } from '@/lib/server/security';

export const dynamic = 'force-dynamic';

/**
 * PAIEMENT DANS L'APPLICATION.
 *
 * Le premier achat se fait hors de l'application, chez Chariow ; le Pulse
 * rattache la formation au compte. Les achats SUIVANTS passent par ici : le
 * serveur ouvre un encaissement chez le fournisseur, puis RENVOIE l'adresse de
 * la page de paiement. Aucune carte, aucun numéro mobile ne transite par notre
 * application — c'est le fournisseur qui encaisse, sur sa propre page.
 *
 * Tant que la clé du fournisseur n'est pas posée, rien n'est simulé et rien
 * n'est écrit : la route répond `paiement_non_configure`, et l'écran le dit.
 */
export async function POST(request: Request) {
  // Refus déterministe avant toute ouverture de base : une origine étrangère ou
  // un corps invalide ne doit pas consommer le compteur Turso du paiement.
  if (!isSameOrigin(request)) return jsonNoStore({ error: 'origin_refused' }, 403);
  const body = await readJsonBody(request);
  if (!body) return jsonNoStore({ error: 'invalid_input' }, 400);
  await trackApiRequest();
  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthorized' }, 401);

  const security = await protectSensitiveRequest(session.db, request, body, 'payments.checkout');
  if (!security.ok) return jsonNoStore({ error: security.error }, security.status);
  const burst = await consumeRateLimit(
    session.db,
    await rateLimitKey('payment.user', session.user.id),
    { limit: 6, windowMs: 10 * 60 * 1000 }
  );
  if (!burst.allowed) return jsonNoStore({ error: 'rate_limited', retryAfterSeconds: burst.retryAfterSeconds }, 429);

  const trainingId = typeof body.trainingId === 'string' ? body.trainingId : '';
  const telephone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (!trainingId) return jsonNoStore({ error: 'invalid_input' }, 400);

  if ((await voiePaiement(session.db)) === null) return jsonNoStore({ error: 'paiement_non_configure' }, 503);

  const formation = await lireFormationPubliee(session.db, trainingId);
  if (!formation) return jsonNoStore({ error: 'introuvable' }, 404);

  const deja = await session.db.execute({
    sql: 'SELECT 1 FROM enrollments WHERE user_id = ? AND training_id = ? LIMIT 1',
    args: [session.user.id, trainingId],
  });
  if (deja.rows.length > 0) return jsonNoStore({ error: 'deja_acquise' }, 409);

  const profil = await lireProfil(session.db, session.user.id);
  const pays = paysParNom(profil?.pays);
  if (telephone.length < 8 || (pays && !telephoneValidePourPays(pays, telephone))) {
    return jsonNoStore({ error: 'invalide' }, 400);
  }

  // Le prix affiché, rien de plus : aucun frais ajouté sur cette voie.
  const total = formation.prixCfa;
  const intentionId = await creerIntention(session.db, {
    userId: session.user.id,
    trainingId,
    montantCfa: total,
    devise: 'XOF',
    provider: 'flutterwave',
  });

  const origine = new URL(request.url).origin;
  const ouverture = await ouvrirPaiementFlutterwave(session.db, {
    reference: intentionId,
    montantCfa: total,
    devise: 'XOF',
    email: session.user.email,
    nom: session.user.displayName,
    telephone,
    pays: pays?.nom ?? '',
    trainingId,
    // Le prototype ramène l'étudiant sur la page de commande, et c'est cette
    // page — côté serveur — qui vérifie le paiement avant d'ouvrir quoi que
    // ce soit. Le fournisseur ajoute lui-même statut et transaction à l'adresse.
    retourUrl: `${origine}/campus/checkout/${encodeURIComponent(trainingId)}`,
  });

  if (!ouverture.ok) return jsonNoStore({ error: ouverture.erreur }, 502);
  return jsonNoStore({ ok: true, lien: ouverture.lien });
}

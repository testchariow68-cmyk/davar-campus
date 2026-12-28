import { annulerChangementCodeSecret } from '@/lib/server/profil';
import { isSameOrigin, jsonNoStore, readJsonBody } from '@/lib/server/http';
import { openDb } from '@/lib/server/turso';
import { trackApiRequest } from '@/lib/server/quota';

export const dynamic = 'force-dynamic';

/** Restauration publique mais protégée par un lien secret à usage unique. */
export async function POST(request: Request) {
  await trackApiRequest();
  if (!isSameOrigin(request)) return jsonNoStore({ error: 'origin_refused' }, 403);
  const body = await readJsonBody(request);
  const token = typeof body?.token === 'string' ? body.token : '';
  if (!token) return jsonNoStore({ ok: false, message: 'Lien de sécurité invalide.' }, 400);

  try {
    const db = await openDb();
    const resultat = await annulerChangementCodeSecret(db, token);
    if (!resultat.ok) {
      return jsonNoStore(
        {
          ok: false,
          message:
            resultat.erreur === 'code_deja_modifie'
              ? 'Le code a déjà été modifié depuis cet e-mail : le lien ne peut plus annuler cette action.'
              : 'Ce lien de sécurité est expiré ou déjà utilisé.',
        },
        400
      );
    }
    return jsonNoStore({ ok: true, message: 'Votre ancien code PIN est rétabli.' });
  } catch {
    return jsonNoStore({ ok: false, message: 'Restauration impossible pour le moment.' }, 503);
  }
}

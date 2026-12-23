import { currentSession } from '@/lib/server/auth';
import { isSameOrigin, jsonNoStore, readJsonBody } from '@/lib/server/http';
import { trackApiRequest } from '@/lib/server/quota';
import { enregistrerOrdreRessources } from '@/lib/server/ressources';

export const dynamic = 'force-dynamic';

/** Enregistre l’ordre personnel des livres ou des audios, jamais celui de « Tout ». */
export async function POST(request: Request) {
  await trackApiRequest();
  if (!isSameOrigin(request)) return jsonNoStore({ error: 'origin_refused' }, 403);
  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthenticated' }, 401);
  if (session.vueTest) return jsonNoStore({ error: 'vue_test_lecture_seule' }, 403);

  const body = await readJsonBody(request);
  const kind = body?.kind === 'book' || body?.kind === 'audio' ? body.kind : null;
  const resourceIds = Array.isArray(body?.resourceIds)
    ? body.resourceIds.filter((id: unknown): id is string => typeof id === 'string')
    : [];
  if (!kind || resourceIds.length === 0) return jsonNoStore({ error: 'invalid_input' }, 400);

  try {
    const resultat = await enregistrerOrdreRessources(
      session.db,
      { userId: session.user.id, kind, resourceIds },
      Date.now()
    );
    if (!resultat.ok) return jsonNoStore({ error: resultat.erreur ?? 'unavailable' }, 400);
    return jsonNoStore({ ok: true });
  } catch {
    return jsonNoStore({ error: 'unavailable' }, 503);
  }
}

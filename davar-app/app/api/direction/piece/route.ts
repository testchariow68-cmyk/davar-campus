import { currentSession } from '@/lib/server/auth';
import { jsonNoStore, readJsonBody } from '@/lib/server/http';
import { etudiantAutorisePourStaff, lireRoles } from '@/lib/server/equipe';
import { clePropre, stockagePret, urlLecture } from '@/lib/server/stockage';

export const dynamic = 'force-dynamic';

/**
 * OUVRIR UNE PIÈCE JOINTE — la capture envoyée par un étudiant au support.
 *
 * Réservé à l'équipe : un étudiant ne réclame pas l'adresse d'un fichier qui
 * n'est pas le sien. L'adresse est signée et ne vit que cinq minutes.
 */
export async function POST(request: Request) {
  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthenticated' }, 401);
  if (session.reel.role === 'student') return jsonNoStore({ error: 'interdit' }, 403);

  const body = await readJsonBody(request, 16 * 1024);
  if (!body) return jsonNoStore({ error: 'invalid_input' }, 400);
  let cle = '';
  let conversationId = '';
  if (typeof body.cle === 'string') cle = body.cle;
  if (typeof body.conversationId === 'string') conversationId = body.conversationId;
  const propre = clePropre(cle.slice(0, 400));
  if (!propre || !propre.startsWith('support/')) return jsonNoStore({ error: 'cle_invalide' }, 400);
  if (session.reel.role !== 'admin' && !conversationId) return jsonNoStore({ error: 'invalid_input' }, 400);

  if (conversationId) {
    const fil = await session.db.execute({
      sql: `SELECT c.mode, c.user_id, c.support_staff_id
            FROM conversations c
            JOIN conversation_messages cm ON cm.conversation_id = c.id
            WHERE c.id = ? AND cm.file_key = ?
            LIMIT 1`,
      args: [conversationId, propre],
    });
    const ligne = fil.rows[0];
    if (!ligne) return jsonNoStore({ error: 'introuvable' }, 404);
    if (session.reel.role === 'staff') {
      const roles = await lireRoles(session.db, session.reel.id);
      if (roles.includes('manager')) {
        // Le manager supervise le périmètre étudiant global.
      } else if (ligne.mode === 'support') {
        if (!roles.includes('support') || ligne.support_staff_id !== session.reel.id) {
          return jsonNoStore({ error: 'interdit' }, 403);
        }
      } else {
        const autorise = await etudiantAutorisePourStaff(
          session.db,
          session.reel.id,
          typeof ligne.user_id === 'string' ? ligne.user_id : '',
          roles
        );
        if (!autorise) return jsonNoStore({ error: 'interdit' }, 403);
      }
    }
  }
  if (!stockagePret()) return jsonNoStore({ error: 'stockage_non_relie' }, 503);

  const adresse = await urlLecture(propre, 300);
  if (!adresse) return jsonNoStore({ error: 'stockage_non_relie' }, 503);
  return jsonNoStore({ ok: true, url: adresse });
}

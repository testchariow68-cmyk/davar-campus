import { currentSession } from '@/lib/server/auth';
import { isSameOrigin, jsonNoStore, readJsonBody } from '@/lib/server/http';
import { trackApiRequest } from '@/lib/server/quota';
import { conversationSupportDeEtudiant, envoyerAuSupport, messagesDeConversation } from '@/lib/server/echanges';
import { notifier, notifierProprietaire } from '@/lib/server/notifications';
import { peutContacterSupport, supportDisponible } from '@/lib/server/equipe';
import { clePropre, stockagePret, urlDepot } from '@/lib/server/stockage';

export const dynamic = 'force-dynamic';

/**
 * ÉTAT DE LA DISCUSSION DIRECTE — le panneau repasse ici régulièrement pour
 * afficher les réponses du support sans changer de page. La disponibilité est
 * déterminée par le rôle Support réellement attribué en base, jamais par un
 * texte affiché dans le navigateur.
 */
export async function GET() {
  await trackApiRequest();
  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthenticated' }, 401);
  if (!(await peutContacterSupport(session.db, session.user))) {
    return jsonNoStore({ ok: true, disponible: false, messages: [] });
  }

  try {
    const disponible = await supportDisponible(session.db);
    if (!disponible) return jsonNoStore({ ok: true, disponible: false, messages: [] });

    const fil = await conversationSupportDeEtudiant(session.db, session.user.id);
    const conversationId = fil?.id ?? null;
    const messages = conversationId ? await messagesDeConversation(session.db, conversationId) : [];
    return jsonNoStore({
      ok: true,
      disponible: true,
      conversationId,
      messages: messages.map((message) => ({
        id: message.id,
        auteur: message.auteur === 'student' ? 'student' : message.auteur === 'coach' ? 'support' : 'sys',
        texte: message.texte,
        atMs: message.atMs,
        fileName: message.fileName,
      })),
    });
  } catch {
    return jsonNoStore({ error: 'unavailable' }, 503);
  }
}

/**
 * ÉCRIRE AU SUPPORT — et joindre une capture.
 *
 * Deux gestes, parce qu'un fichier ne traverse pas notre base :
 *   1. « depot »  : on demande une adresse de dépôt valable quinze minutes ;
 *   2. « envoyer » : l'étudiant dépose son fichier, puis envoie son message
 *                    avec la clé. Seule la clé est conservée.
 */
export async function POST(request: Request) {
  await trackApiRequest();
  if (!isSameOrigin(request)) return jsonNoStore({ error: 'origin_refused' }, 403);
  const session = await currentSession();
  if (!session) return jsonNoStore({ error: 'unauthenticated' }, 401);
  if (!(await peutContacterSupport(session.db, session.user))) return jsonNoStore({ error: 'support_non_concerne' }, 403);
  if (session.vueTest) return jsonNoStore({ error: 'vue_test_lecture_seule' }, 403);

  const body = await readJsonBody(request);
  const action = typeof body?.action === 'string' ? body.action : '';
  const maintenant = Date.now();

  if (action === 'depot') {
    if (!stockagePret()) {
      return jsonNoStore(
        { error: 'stockage_non_relie', message: "Le stockage des fichiers n’est pas encore relié : impossible de joindre une capture." },
        503
      );
    }
    const nomPropose = typeof body?.fileName === 'string' ? body.fileName.toLowerCase() : '';
    const extension = /^[a-z0-9.]{1,12}$/.test(nomPropose.split('.').pop() ?? '') ? nomPropose.split('.').pop() : 'png';
    const cle = clePropre(`support/${session.user.id}/${maintenant.toString(36)}-${Math.random().toString(36).slice(2, 8)}.${extension}`);
    if (!cle) return jsonNoStore({ error: 'cle_invalide' }, 400);
    const adresse = await urlDepot(cle, 900, maintenant);
    return jsonNoStore({ ok: true, url: adresse, cle, message: 'Adresse de dépôt prête (15 minutes).' });
  }

  if (action === 'envoyer') {
    const texte = typeof body?.body === 'string' ? body.body.trim() : '';
    if (texte.length < 10) return jsonNoStore({ error: 'message_trop_court', message: 'Décrivez votre problème en quelques mots.' }, 400);
    const mode = body?.mode === 'discussion' ? 'discussion' : 'report';
    if (mode === 'discussion' && !(await supportDisponible(session.db))) {
      return jsonNoStore(
        {
          error: 'support_indisponible',
          disponible: false,
          message: 'Discussion en direct indisponible. Aucun conseiller support n’est disponible pour le moment. Écrivez-nous : réponse garantie sous 48 h maximum.',
        },
        409
      );
    }
    const cle = typeof body?.fileKey === "string" ? clePropre(body.fileKey.slice(0, 300)) : null;
    const nom = typeof body?.fileName === "string" ? body.fileName.slice(0, 120) : null;
    try {
      const envoi = await envoyerAuSupport(
        session.db,
        {
          userId: session.user.id,
          formationId: typeof body?.formationId === 'string' ? body.formationId : null,
          texte,
          fileKey: cle,
          fileName: nom,
          requiertSupport: mode === 'discussion',
        },
        maintenant
      );
      const notification = {
        titre: mode === 'discussion' ? 'Nouveau message dans une discussion support' : 'Nouveau report au support',
        corps: `${session.user.displayName} a écrit au support${cle ? ' (avec une pièce jointe)' : ''}.`,
        route: `/direction/conversations/${envoi.conversationId}`,
        kind: 'support',
      };
      if (envoi.supportStaffId) {
        await notifier(session.db, { userId: envoi.supportStaffId, ...notification }, maintenant);
      } else if (mode === 'report') {
        // Un report reste traçable même lorsqu'aucun conseiller Support n'est
        // connecté : le propriétaire reçoit le repli annoncé au campus.
        await notifierProprietaire(session.db, notification, maintenant);
      }
      return jsonNoStore({
        ok: true,
        conversationId: envoi.conversationId,
        messageId: envoi.messageId,
        atMs: maintenant,
        message:
          mode === 'discussion'
            ? 'Message transmis dans la discussion en temps réel. L’équipe vous répond ici même.'
            : 'Signalement transmis. L’équipe vous répond sous 48 h maximum.',
      });
    } catch (erreur) {
      if (erreur instanceof Error && erreur.message === 'support_indisponible') {
        return jsonNoStore(
          {
            error: 'support_indisponible',
            disponible: false,
            message: 'Discussion en direct indisponible. Aucun conseiller support n’est disponible pour le moment. Écrivez-nous : réponse garantie sous 48 h maximum.',
          },
          409
        );
      }
      return jsonNoStore({ error: 'unavailable' }, 503);
    }
  }

  return jsonNoStore({ error: 'invalid_input' }, 400);
}

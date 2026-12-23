import {
  AuthError,
  consumeRateLimit,
  createEmailToken,
  httpStatusForAuthError,
  normalizeEmail,
  rateLimitKey,
} from '@/lib/server/auth-core';
import { clientIp, isSameOrigin, jsonNoStore, linkOrigin, readJsonBody } from '@/lib/server/http';
import { mailerConfigured, sendEmail, sendUnknownPasswordResetNotice } from '@/lib/server/mailer';
import { openDb } from '@/lib/server/turso';
import { trackApiRequest } from '@/lib/server/quota';
import { protectSensitiveRequest } from '@/lib/server/security';

export const dynamic = 'force-dynamic';

/**
 * « MOT DE PASSE OUBLIÉ ? » — la fenêtre du prototype, avec un vrai envoi.
 *
 * Une seule réponse, toujours la même, que le compte existe ou non : jamais
 * cette route ne dit si une adresse est inscrite. Le jeton ne vaut qu'une heure
 * et ne sert qu'une fois.
 */
export async function POST(request: Request) {
  await trackApiRequest();
  if (!isSameOrigin(request)) return jsonNoStore({ error: 'origin_refused' }, 403);
  const body = await readJsonBody(request);
  if (!body) return jsonNoStore({ error: 'invalid_input' }, 400);

  // Ces garde-fous sont évalués avant toute lecture de compte : une panne de
  // relais ou d’origine produit le même état extérieur pour toute adresse.
  if (!mailerConfigured()) return jsonNoStore({ error: 'email_delivery_not_configured' }, 503);
  const origin = linkOrigin(request);
  if (!origin) return jsonNoStore({ error: 'origin_not_configured' }, 503);

  const db = await openDb();
  const security = await protectSensitiveRequest(db, request, body, 'auth.password-reset-request');
  if (!security.ok) return jsonNoStore({ error: security.error }, security.status);
  try {
    const bucket = await rateLimitKey('reset.demande', clientIp(request));
    const verdict = await consumeRateLimit(db, bucket, { limit: 5, windowMs: 60 * 60 * 1000 });
    if (!verdict.allowed) throw new AuthError('rate_limited', undefined, verdict.retryAfterSeconds);

    const email = normalizeEmail(body.email);
    // Le débit est limité par origine et par adresse normalisée : une personne
    // ne peut pas inonder la boîte d’un tiers de demandes de reset. La clé est
    // hachée par rateLimitKey, jamais enregistrée en clair.
    const emailBucket = await rateLimitKey('reset.demande.email', email);
    const emailVerdict = await consumeRateLimit(db, emailBucket, { limit: 5, windowMs: 60 * 60 * 1000 });
    if (!emailVerdict.allowed) throw new AuthError('rate_limited', undefined, emailVerdict.retryAfterSeconds);
    const trouve = await db.execute({
      sql: 'SELECT id, display_name FROM users WHERE email_normalized = ? LIMIT 1',
      args: [email],
    });
    const row = trouve.rows[0];
    if (!row) {
      // Aucun compte lié : aucun jeton ni lien n’est créé. Une information
      // facultative, sans lien ni jeton, peut partir par Apps Script ; ses
      // compteurs dédiés empêchent d’en faire un outil d’envoi en boucle.
      const noticeIp = await rateLimitKey('reset.inconnu.notice.ip', clientIp(request));
      const noticeEmail = await rateLimitKey('reset.inconnu.notice.email', email);
      const [ipNotice, emailNotice] = await Promise.all([
        consumeRateLimit(db, noticeIp, { limit: 3, windowMs: 60 * 60 * 1000 }),
        consumeRateLimit(db, noticeEmail, { limit: 1, windowMs: 24 * 60 * 60 * 1000 }),
      ]);
      if (ipNotice.allowed && emailNotice.allowed) {
        // Le texte ne porte aucun lien ni jeton. En cas de panne du relais,
        // l’exception rejoint le même état générique que pour un envoi connu.
        await sendUnknownPasswordResetNotice(email, db);
      }
      return jsonNoStore({ ok: true });
    }

    const jeton = await createEmailToken(db, String(row.id), 'reset_password', Date.now(), 60 * 60 * 1000);
    const url = `${origin}/reinitialiser?token=${encodeURIComponent(jeton)}`;
    const prenom = String(row.display_name ?? '').trim() || 'Bonjour';
    await sendEmail(
      {
        to: email,
        subject: 'DAVAR Campus — réinitialisation de votre mot de passe',
        text: [
          `${prenom},`,
          '',
          'Vous avez demandé un nouveau mot de passe pour votre accès au campus Davar Académie.',
          'Choisissez-en un ici :',
          url,
          '',
          'Ce lien est valable une heure et ne sert qu’une seule fois.',
          'Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : votre mot de passe reste inchangé.',
          '',
          'DAVAR Académie — Abidjan',
        ].join('\n'),
      },
      db
    );

    // Volontairement identique dans tous les cas : on ne dit jamais si l'adresse existe.
    return jsonNoStore({ ok: true });
  } catch (error) {
    if (error instanceof AuthError)
      return jsonNoStore(
        { error: error.code, retryAfterSeconds: error.retryAfterSeconds },
        httpStatusForAuthError(error.code)
      );
    return jsonNoStore({ error: 'unavailable' }, 503);
  }
}

import { redirect } from 'next/navigation';
import { SignupForm } from '@/components/SignupForm';
import { currentSession } from '@/lib/server/auth';
import { routeApresConnexion } from '@/lib/role-route';
import { mailerConfigured } from '@/lib/server/mailer';
import { openDb } from '@/lib/server/turso';
import { isDevelopment } from '@/lib/server/http';
import { sensitiveSecurityConfig } from '@/lib/server/security';

export const metadata = { title: 'Inscription — Davar Académie Campus' };
export const dynamic = 'force-dynamic';

/**
 * INSCRIPTION — deux étapes, comme le prototype.
 *
 * Le titre et le texte d'accroche appartiennent à chaque étape : c'est le
 * formulaire qui les porte, exactement comme vSignup dans le prototype.
 */
export default async function InscriptionPage({
  searchParams,
}: {
  searchParams: Promise<{ invitation?: string | string[] }>;
}) {
  const params = await searchParams;
  const invitation = typeof params.invitation === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(params.invitation)
    ? params.invitation
    : undefined;
  const session = await currentSession();
  if (session) redirect(routeApresConnexion(session.reel.role));

  let configured = true;
  try {
    await openDb();
  } catch {
    configured = false;
  }
  const emailFlowReady = mailerConfigured() || isDevelopment();
  const security = sensitiveSecurityConfig();

  return (
    <div className="login-glass">
      {/* L'anneau de l'animation, sans les écritures, est tout en haut.
          Le slogan reste dessous avec un peu d'air avant la carte. */}
      <div className="lg-bloc">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="lg-anneau" src="/campus-anneau.svg" alt="DAVAR ACADÉMIE CAMPUS" />
      </div>
      <div className="gcard">
        {!configured ? (
          <>
            <h1>Créer mon compte</h1>
            <div className="banner warn" role="status">
              <span>
                Base non reliée sur ce serveur : l’inscription est fermée (voir <strong>MISE-EN-SERVICE.md</strong>).
              </span>
            </div>
          </>
        ) : !emailFlowReady ? (
          <>
            <h1>Créer mon compte</h1>
            <div className="banner warn" role="status">
              <span>
                Inscriptions momentanément fermées : l’envoi des e-mails de confirmation n’est pas encore
                configuré. Aucun compte ne sera créé tant que cette étape n’est pas prête.
              </span>
            </div>
          </>
        ) : (
          <SignupForm invitation={invitation} {...security} />
        )}
      </div>
      <div className="lg-pied">
        <div className="gl-foot">© 2026 Davar Académie — Abidjan, Côte d’Ivoire</div>
      </div>
    </div>
  );
}

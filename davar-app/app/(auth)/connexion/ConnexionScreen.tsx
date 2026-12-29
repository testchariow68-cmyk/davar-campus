import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/LoginForm';
import { currentSession } from '@/lib/server/auth';
import { routeApresConnexion } from '@/lib/role-route';
import { openDb } from '@/lib/server/turso';
import { sensitiveSecurityConfig } from '@/lib/server/security';

/**
 * Écran de connexion partagé par /connexion et la racine.
 *
 * Il vit dans un module de composant, pas dans un autre fichier `page.tsx` :
 * vinext construit chaque segment de route séparément et ne doit pas traiter
 * la page /connexion comme un sous-composant de la page d'accueil.
 */
export default async function ConnexionScreen() {
  const session = await currentSession();
  if (session) redirect(routeApresConnexion(session.reel.role));

  let configured = true;
  try {
    await openDb();
  } catch {
    configured = false;
  }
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
        <h1>DAVAR ACADÉMIE CAMPUS</h1>
        <p>Connectez-vous</p>
        {configured ? (
          <LoginForm {...security} />
        ) : (
          <div className="banner warn mt16" role="status">
            <span>
              Le campus n’est pas encore relié à sa base : la connexion est fermée sur ce serveur.
              Renseignez les variables Turso (voir <strong>MISE-EN-SERVICE.md</strong>).
            </span>
          </div>
        )}
      </div>
      <div className="lg-pied">
        <div className="gl-foot">© 2026 Davar Académie — Abidjan, Côte d’Ivoire</div>
      </div>
    </div>
  );
}

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { NavigationParametres } from '@/components/campus/NavigationParametres';
import { currentSession } from '@/lib/server/auth';
import { peutContacterSupport } from '@/lib/server/equipe';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Paramètres — Davar Académie Campus' };

/** Index des réglages : chaque rubrique s’ouvre comme une page intérieure. */
export default async function ParametresPage() {
  const session = await currentSession();
  if (!session) redirect('/connexion');
  const assistance = !session.vueTest && await peutContacterSupport(session.db, session.user);

  return (
    <div className="settings-page">
      <div className="page-head settings-page-head">
        <div>
          <div className="eyebrow mb8">Mon compte</div>
          <h1>Paramètres</h1>
          <p>Réglez votre expérience, votre sécurité et vos appareils.</p>
        </div>
      </div>
      <NavigationParametres assistance={assistance} />
      <div className="settings-separated-link">
        <span>Vos informations personnelles sont dans un espace distinct.</span>
        <Link href="/campus/profil">Ouvrir Mon profil <span aria-hidden="true">›</span></Link>
      </div>
    </div>
  );
}

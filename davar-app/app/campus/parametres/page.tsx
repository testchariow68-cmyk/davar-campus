import Link from 'next/link';
import { redirect } from 'next/navigation';
import { NavigationParametres } from '@/components/campus/NavigationParametres';
import { ParametresEcran } from '@/components/campus/ParametresEcran';
import { GestionSessions } from '@/components/campus/GestionSessions';
import { currentSession } from '@/lib/server/auth';
import { lireProfil } from '@/lib/server/profil';
import { lireReglages } from '@/lib/server/settings';
import { etatEmpreinte } from '@/lib/server/passkeys';
import { peutContacterSupport } from '@/lib/server/equipe';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Paramètres — Davar Académie Campus' };

/** Tous les réglages du compte sont regroupés ici, par thème. */
export default async function ParametresPage() {
  const session = await currentSession();
  if (!session) redirect('/connexion');
  const assistance = !session.vueTest && await peutContacterSupport(session.db, session.user);
  const [profil, reglages, empreinte] = await Promise.all([
    lireProfil(session.db, session.user.id),
    lireReglages(session.db),
    etatEmpreinte(session.db, session.reel.id),
  ]);
  if (!profil) redirect('/connexion');

  return (
    <div className="settings-page settings-all-page">
      <div className="page-head settings-page-head">
        <div>
          <div className="eyebrow mb8">Mon compte</div>
          <h1>Paramètres</h1>
          <p>Tous vos réglages, regroupés par thème, dans une seule partie.</p>
        </div>
      </div>

      <NavigationParametres assistance={assistance} />

      <ParametresEcran
        section="tous"
        email={session.reel.email}
        contacts={{
          whatsapp: reglages['support.whatsapp'],
          telephone: reglages['support.phone'],
          courriel: reglages['support.email'],
        }}
        echelleInitiale={profil.preferences.echelle}
        notificationsInitiales={profil.preferences.notifications}
        paysInitial={profil.pays}
        telephoneInitial={profil.telephone}
        empreinteActive={empreinte.active}
        utilisateurId={session.reel.id}
        assistanceAutorisee={assistance}
      />

      <section className="settings-theme settings-theme-appareils" id="parametres-appareils" aria-labelledby="parametres-appareils-titre">
        <div className="settings-group-title" id="parametres-appareils-titre">Appareils</div>
        <p className="small muted settings-intro">Gérez les deux contextes autorisés pour votre compte. Un nouvel appareil doit passer par le QR.</p>
        <GestionSessions />
      </section>

      <div className="settings-separated-link">
        <span>Votre identité et votre photo restent dans Mon profil.</span>
        <Link href="/campus/profil">Ouvrir Mon profil <span aria-hidden="true">›</span></Link>
      </div>
    </div>
  );
}

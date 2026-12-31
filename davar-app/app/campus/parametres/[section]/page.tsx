import { notFound, redirect } from 'next/navigation';
import { EnTeteParametre } from '@/components/campus/NavigationParametres';
import { ParametresEcran, type SectionParametres } from '@/components/campus/ParametresEcran';
import { GestionSessions } from '@/components/campus/GestionSessions';
import { currentSession } from '@/lib/server/auth';
import { lireProfil } from '@/lib/server/profil';
import { lireReglages } from '@/lib/server/settings';
import { etatEmpreinte } from '@/lib/server/passkeys';
import { peutContacterSupport } from '@/lib/server/equipe';

export const dynamic = 'force-dynamic';

const RUBRIQUES: Record<SectionParametres, { titre: string; description: string }> = {
  apparence: { titre: 'Apparence', description: 'Ajustez la présentation du campus.' },
  notifications: { titre: 'Notifications', description: 'Choisissez les informations que vous souhaitez recevoir.' },
  securite: { titre: 'Sécurité', description: 'Gérez la connexion biométrique de cet appareil.' },
  coordonnees: { titre: 'Pays et téléphone', description: 'Gardez vos coordonnées à jour.' },
  assistance: { titre: 'Assistance', description: 'Contactez l’équipe DAVAR.' },
};

export default async function ParametreDetailPage({ params }: { params: Promise<{ section: string }> }) {
  const session = await currentSession();
  if (!session) redirect('/connexion');
  const { section } = await params;
  const assistance = !session.vueTest && await peutContacterSupport(session.db, session.user);

  if (section === 'appareils') {
    return (
      <div className="settings-page settings-detail-page">
        <EnTeteParametre titre="Appareils" description="Gérez les deux contextes autorisés pour votre compte." />
        <GestionSessions />
      </div>
    );
  }

  if (!(section in RUBRIQUES)) notFound();
  if (section === 'assistance' && !assistance) redirect('/campus/parametres');
  const rubrique = RUBRIQUES[section as SectionParametres];
  const [profil, reglages, empreinte] = await Promise.all([
    lireProfil(session.db, session.user.id),
    lireReglages(session.db),
    etatEmpreinte(session.db, session.reel.id),
  ]);
  if (!profil) redirect('/connexion');

  return (
    <div className="settings-page settings-detail-page">
      <EnTeteParametre titre={rubrique.titre} description={rubrique.description} />
      <ParametresEcran
        section={section as SectionParametres}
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
    </div>
  );
}

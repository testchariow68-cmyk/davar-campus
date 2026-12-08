import { redirect } from 'next/navigation';
import { CertificatsCampus } from '@/components/campus/CertificatsCampus';
import { currentSession } from '@/lib/server/auth';
import { certificatsDeEtudiant, demandesDeEtudiant } from '@/lib/server/certificats';
import { formationActivePour, listUserTrainings, progressionFormation } from '@/lib/server/campus';
import { lirePreferences } from '@/lib/server/profil';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mes certificats — Davar Académie Campus' };

/** MES CERTIFICATS — validations, demandes et annulation restent réunies sur une page. */
export default async function CertificatsPage() {
  const session = await currentSession();
  if (!session) redirect('/connexion');

  const [certificats, demandes, formations, preferences] = await Promise.all([
    certificatsDeEtudiant(session.db, session.user.id),
    demandesDeEtudiant(session.db, session.user.id),
    listUserTrainings(session.db, session.user.id),
    lirePreferences(session.db, session.user.id),
  ]);
  const activeId = formationActivePour(formations, preferences.formationActiveId)?.id ?? null;

  return (
    <CertificatsCampus
      certificats={certificats}
      demandes={demandes}
      formations={formations.map((formation) => {
        const progression = progressionFormation(formation);
        return {
          id: formation.id,
          titre: formation.title,
          dejaCertifiee: certificats.some((certificat) => certificat.formationTitle === formation.title),
          dejaDemande: demandes.some((demande) => demande.formation === formation.title && demande.statut === 'pending'),
          progression: progression.pct,
          terminee: progression.terminee,
          active: formation.id === activeId,
        };
      })}
    />
  );
}

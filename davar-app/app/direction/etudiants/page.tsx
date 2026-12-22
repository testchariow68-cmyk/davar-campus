import { redirect } from 'next/navigation';
import { EtudiantsOutils } from '@/components/direction/EtudiantsOutils';
import { sessionSection } from '@/lib/server/direction-access';
import { etudiantsAutorisesPourStaff, lireRoles } from '@/lib/server/equipe';
import { listerEtudiants, listerFormations } from '@/lib/server/direction';

export const dynamic = 'force-dynamic';

/** Les étudiants : qui ils sont, ce qu'ils ont, et les gestes que la direction peut faire. */
export default async function EtudiantsPage() {
  const session = await sessionSection('etudiants');
  if (!session) redirect('/connexion');

  const roles = session.reel.role === 'staff' ? await lireRoles(session.db, session.reel.id) : [];
  const estSuperAdministrateur = session.reel.role === 'admin';
  const estManager = roles.includes('manager');
  const idsAutorises = estSuperAdministrateur
    ? undefined
    : await etudiantsAutorisesPourStaff(session.db, session.reel.id, roles);
  const [etudiants, formations] = await Promise.all([
    listerEtudiants(session.db, '', 100, false, { idsAutorises }),
    listerFormations(session.db),
  ]);

  return (
    <div>
      <h1 className="mb8">Étudiants</h1>
      <p className="small muted mb16">
        Un accès ne s&apos;ouvre qu&apos;à une adresse <strong>confirmée</strong> et sur un compte actif : ouvrir un accès à
        une adresse non confirmée donnerait une promesse que la connexion ne pourrait pas tenir.
      </p>
      <div className="banner info mb16" role="note">
        <span>
          <strong>{estSuperAdministrateur ? 'Super Administrateur' : estManager ? 'Manager' : 'Lecture seule'}</strong> :{' '}
          {estSuperAdministrateur
            ? 'vous pouvez ouvrir ou retirer un accès, suspendre un compte et utiliser le bouton « Test ».'
            : estManager
              ? 'vous pouvez retirer un accès offert par la direction et suspendre ou réactiver un compte. Les accès, les comptes Test et les rôles restent réservés au Super Administrateur.'
              : 'vous pouvez consulter les étudiants, mais ces actions restent réservées au Manager et au Super Administrateur.'}
          {' '}Le bouton <strong>Test</strong> ne simule pas une connexion : il marque un compte comme compte d&apos;essai, l&apos;exclut des chiffres et des exports, et ne change ni ses droits ni son statut.
        </span>
      </div>
      <EtudiantsOutils
        etudiants={etudiants}
        formations={formations.map((formation) => ({ id: formation.id, title: formation.title }))}
        peutRetirerAcces={estSuperAdministrateur || estManager}
        peutRetirerAchat={estSuperAdministrateur}
        peutSuspendre={estSuperAdministrateur || estManager}
        peutOuvrirAcces={estSuperAdministrateur}
        peutMarquerTest={estSuperAdministrateur}
      />
    </div>
  );
}

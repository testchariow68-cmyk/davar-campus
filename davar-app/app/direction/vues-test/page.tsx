import { redirect } from 'next/navigation';
import { ComptesTest } from '@/components/direction/ComptesTest';
import { sessionProprietaire } from '@/lib/server/direction-access';
import { COMPTES_TEST, listerComptesTest } from '@/lib/server/vue-test';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Vues de test — Direction' };

/**
 * Les vues de test permettent au Super Admin de vérifier chaque coquille sans
 * ouvrir les comptes réels d'étudiants ou de membres de l'équipe.
 */
export default async function VuesTestPage() {
  const proprietaire = await sessionProprietaire();
  if (!proprietaire) redirect('/direction');
  const comptes = await listerComptesTest(proprietaire.db);

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow mb8">Super Admin</div>
          <h1 style={{ fontSize: 19 }}>Vues de test</h1>
          <p>
            Regardez le campus comme un étudiant ou comme chaque fonction de l’équipe, sans ouvrir ni modifier le
            compte d’une vraie personne.
          </p>
        </div>
      </div>
      <ComptesTest
        comptesInitiaux={comptes}
        modeles={COMPTES_TEST}
      />
    </>
  );
}

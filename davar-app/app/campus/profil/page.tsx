import { redirect } from 'next/navigation';
import { ProfilReglages } from '@/components/campus/ProfilReglages';
import { currentSession } from '@/lib/server/auth';
import { lireProfil } from '@/lib/server/profil';
import { peutContacterSupport } from '@/lib/server/equipe';
import { lireReglages } from '@/lib/server/settings';
import { stockagePret, urlLecture } from '@/lib/server/stockage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mon profil — DAVAR ACADÉMIE' };

/** MON PROFIL — la page du prototype, sur la vraie base. */
export default async function ProfilPage() {
  const session = await currentSession();
  if (!session) redirect('/connexion');
  const [profil, reglages, assistanceAutorisee] = await Promise.all([
    lireProfil(session.db, session.user.id),
    lireReglages(session.db),
    session.vueTest ? Promise.resolve(false) : peutContacterSupport(session.db, session.user),
  ]);
  if (!profil) redirect('/connexion');

  const photoUrl =
    profil.preferences.photoCle && stockagePret()
      ? await urlLecture(profil.preferences.photoCle, 300)
      : profil.nom.trim().toLocaleLowerCase('fr-FR') === 'awa visiteuse'
        ? '/demo/awa-visiteuse.jpg'
        : null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 style={{ fontSize: 19 }}>Mon profil</h1>
          <p>Vos informations personnelles.</p>
        </div>
      </div>

      <ProfilReglages
        nomInitial={profil.nom}
        email={profil.email}
        membreDepuis={new Date(profil.membreDepuisMs).toLocaleDateString('fr-FR', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })}
        photoUrl={photoUrl}
        depotsPossibles={stockagePret()}
        nomSurCertificat={session.user.role === 'student'}
        assistanceAutorisee={assistanceAutorisee}
        contacts={{
          whatsapp: reglages['support.whatsapp'],
          telephone: reglages['support.phone'],
          courriel: reglages['support.email'],
        }}
      />
    </>
  );
}

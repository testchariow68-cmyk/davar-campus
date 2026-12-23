import { redirect } from 'next/navigation';
import { RecompensesCampus } from '@/components/campus/RecompensesCampus';
import { currentSession } from '@/lib/server/auth';
import { badgesDeEtudiant, catalogueBadges, installerCatalogue } from '@/lib/server/recompenses';
import { listUserTrainings } from '@/lib/server/campus';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mes récompenses — Davar Académie Campus' };

/** MES RÉCOMPENSES — `vRewards()` du prototype, sans section ajoutée. */
export default async function DistinctionsPage() {
  const session = await currentSession();
  if (!session) redirect('/connexion');

  let [obtenus, catalogue] = await Promise.all([
    badgesDeEtudiant(session.db, session.user.id),
    catalogueBadges(session.db),
  ]);
  if (catalogue.length === 0) {
    const formations = await listUserTrainings(session.db, session.user.id);
    await installerCatalogue(session.db, formations.map((formation) => ({ id: formation.id, title: formation.title })));
    catalogue = await catalogueBadges(session.db);
  }

  // Le prototype compte uniquement les définitions réellement découvrables
  // (les emplacements de formation sans nom restent hors de la collection).
  const total = catalogue.filter((badge) => Boolean(badge.shortText)).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mes récompenses</h1>
          <p>Les étapes qui racontent votre parcours.</p>
        </div>
      </div>
      <RecompensesCampus
        total={total}
        obtenus={obtenus.map((badge) => ({
          id: badge.id,
          name: badge.name,
          cat: badge.cat,
          icon: badge.icon,
          description: badge.description,
          shortText: badge.shortText,
          emotionText: badge.emotionText,
          obtenuLeMs: badge.obtenuLeMs,
          source: badge.source,
          personnalise: badge.personnalise
            ? { assetSvg: badge.personnalise.assetSvg, assetAlt: badge.personnalise.assetAlt }
            : undefined,
        }))}
      />
    </>
  );
}

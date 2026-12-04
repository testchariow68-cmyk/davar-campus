import { redirect } from 'next/navigation';
import Link from 'next/link';
import { analyseActivite } from '@/lib/server/analytique';
import { lireJournal } from '@/lib/server/journal';
import { sessionSection } from '@/lib/server/direction-access';
import { depuis } from '@/lib/server/campus-recents';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Activités — Direction' };

type Onglet = 'etudiants' | 'equipe';

const quand = (atMs: number) =>
  new Date(atMs).toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

function OngletsActivite({ actif }: { actif: Onglet }) {
  return (
    <nav className="activity-tabs" aria-label="Activités">
      <Link className={`activity-tab${actif === 'etudiants' ? ' active' : ''}`} href="/direction/activites?onglet=etudiants" aria-current={actif === 'etudiants' ? 'page' : undefined}>
        Étudiants
      </Link>
      <Link className={`activity-tab${actif === 'equipe' ? ' active' : ''}`} href="/direction/activites?onglet=equipe" aria-current={actif === 'equipe' ? 'page' : undefined}>
        Équipe
      </Link>
    </nav>
  );
}

function ActivitesEtudiants({ analyse }: { analyse: Awaited<ReturnType<typeof analyseActivite>> }) {
  return (
    <>
      <div className="grid g3 mb16">
        <div className="card card-pad">
          <div className="eyebrow">Étudiants suivis</div>
          <div className="activity-kpi">{analyse.suivis}</div>
          <div className="xs muted">Les comptes de test ne sont comptés nulle part.</div>
        </div>
        <div className="card card-pad">
          <div className="eyebrow">Actifs sur 30 jours</div>
          <div className="activity-kpi">{analyse.actifsTrenteJours}</div>
          <div className="xs muted">
            {analyse.suivis === 0
              ? 'Aucun étudiant pour l’instant.'
              : `${Math.round((analyse.actifsTrenteJours / analyse.suivis) * 100)} % des étudiants suivis se sont connectés.`}
          </div>
        </div>
        <div className="card card-pad">
          <div className="eyebrow">Sans connexion</div>
          <div className="activity-kpi">{analyse.jamaisConnectes}</div>
          <div className="xs muted">
            n’ont jamais ouvert le campus · {analyse.endormis} endormi(s) depuis plus de 30 jours.
          </div>
        </div>
      </div>

      <div className="card card-pad activity-table-card">
        {analyse.etudiants.length === 0 ? (
          <div className="empty small">Aucun étudiant pour l&apos;instant.</div>
        ) : (
          <table className="dv-tbl">
            <thead>
              <tr>
                <th>Étudiant</th>
                <th>Connexions (30 j)</th>
                <th>Dernière connexion</th>
                <th>Dernière activité</th>
                <th>Questions (30 j)</th>
              </tr>
            </thead>
            <tbody>
              {analyse.etudiants.map((etudiant) => (
                <tr key={etudiant.id}>
                  <td><b className="small">{etudiant.nom}</b></td>
                  <td><b className="small">{etudiant.connexionsTrenteJours}</b></td>
                  <td className="small muted">{etudiant.derniereConnexionMs == null ? '—' : depuis(etudiant.derniereConnexionMs)}</td>
                  <td className="small muted">{etudiant.derniereActiviteMs == null ? 'jamais' : depuis(etudiant.derniereActiviteMs)}</td>
                  <td className="small">{etudiant.questionsTrenteJours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="xs faint mt8">
          « Dernière activité » tient compte des leçons, livres, audios, évaluations, certificats et questions à
          l&apos;assistant — pas seulement des connexions. Le détail des questions est dans <Link href="/direction/assistants">Analyse des assistants</Link>.
        </p>
      </div>
    </>
  );
}

function ActivitesEquipe({ lignes, proprietaire }: { lignes: Awaited<ReturnType<typeof lireJournal>>; proprietaire: boolean }) {
  const importantes = lignes.filter((ligne) => ligne.niveau === 'importante');
  return (
    <>
      <div className="grid g3 mb16">
        <div className="card card-pad">
          <div className="eyebrow">Actions enregistrées</div>
          <div className="activity-kpi">{lignes.length}</div>
          <div className="xs muted">Les 120 plus récentes. Une action refusée ne s&apos;écrit pas.</div>
        </div>
        <div className="card card-pad">
          <div className="eyebrow">Actions importantes</div>
          <div className="activity-kpi">{importantes.length}</div>
          <div className="xs muted">Accès, rôles, purge, export, publication de formation…</div>
        </div>
        <div className="card card-pad">
          <div className="eyebrow">Dernière action</div>
          <div className="activity-kpi activity-kpi-date">{lignes[0] ? quand(lignes[0].atMs) : '—'}</div>
          <div className="xs muted">{lignes[0] ? `${lignes[0].acteur} ${lignes[0].libelle}` : 'Aucune action pour l’instant.'}</div>
        </div>
      </div>

      <div className="card card-pad activity-table-card">
        {lignes.length === 0 ? (
          <div className="empty small">Aucune activité enregistrée pour l&apos;instant. Les prochaines actions apparaîtront ici.</div>
        ) : (
          <table className="dv-tbl">
            <thead>
              <tr><th>Membre</th><th>Action</th><th>Détail</th><th>Niveau</th><th>Date et heure</th></tr>
            </thead>
            <tbody>
              {lignes.map((ligne) => (
                <tr key={ligne.id}>
                  <td><b className="small">{ligne.acteur}</b></td>
                  <td className="small">{ligne.libelle}</td>
                  <td className="small muted">{ligne.detail ?? '—'}</td>
                  <td>{ligne.niveau === 'importante' ? <span className="badge b-amber">importante</span> : <span className="badge">routine</span>}</td>
                  <td className="small muted">{quand(ligne.atMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="xs faint mt8">
          Chaque membre autorisé voit le même onglet Équipe dans son périmètre{proprietaire ? '' : ', hors gestes du Super Administrateur'}.
        </p>
      </div>
    </>
  );
}

/** Un seul écran d'activité : deux onglets, un même contrôle d'accès et un rendu commun. */
export default async function ActivitesPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  const session = await sessionSection('activites');
  if (!session) redirect('/connexion');
  const params = await searchParams;
  const onglet: Onglet = params.onglet === 'equipe' ? 'equipe' : 'etudiants';
  const proprietaire = session.user.role === 'admin';

  const [analyse, lignes] = await Promise.all([
    onglet === 'etudiants' ? analyseActivite(session.db) : Promise.resolve(null),
    onglet === 'equipe' ? lireJournal(session.db, { limite: 120, horsProprietaire: !proprietaire }) : Promise.resolve([]),
  ]);

  return (
    <>
      <div className="page-head direction-page-head activity-page-head">
        <div>
          <div className="eyebrow">Pilotage</div>
          <h1>Activités</h1>
          <p>Suivez le travail des étudiants et les actions de l’équipe dans un même espace, avec les mêmes droits pour chaque membre autorisé.</p>
        </div>
        <OngletsActivite actif={onglet} />
      </div>
      {onglet === 'etudiants' && analyse ? <ActivitesEtudiants analyse={analyse} /> : <ActivitesEquipe lignes={lignes} proprietaire={proprietaire} />}
    </>
  );
}

import { redirect } from 'next/navigation';
import { Icon } from '@/components/campus/Icon';
import { BadgeSymbole } from '@/components/campus/BadgeSymbole';
import { currentSession } from '@/lib/server/auth';
import { badgesDeEtudiant, catalogueBadges, installerCatalogue } from '@/lib/server/recompenses';
import { listUserTrainings } from '@/lib/server/campus';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mes récompenses — Davar Académie Campus' };

function quand(atMs: number): string {
  return new Date(atMs).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

/** MES RÉCOMPENSES — une liste lisible raconte mieux le parcours qu’une carte géante. */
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
  const obtenusIds = new Set(obtenus.map((badge) => badge.id));
  const aConquerir = catalogue.filter((badge) => !obtenusIds.has(badge.id));

  return (
    <>
      <div className="page-head rewards-page-head">
        <div>
          <h1>Mes récompenses</h1>
          <p>Chaque distinction reconnaît un progrès réel et se gagne en avançant dans votre parcours.</p>
        </div>
        <span className="rewards-count"><Icon nom="award" taille={15} /> {obtenus.length} obtenue{obtenus.length > 1 ? 's' : ''}</span>
      </div>

      <div className="banner info rewards-progress-note mb16">
        <Icon nom="trend" taille={16} />
        <span className="small"><b>Votre progression déverrouille les distinctions.</b> Aucune ne s’achète : chaque étape vient de votre travail.</span>
      </div>

      <section className="reward-section">
        <div className="cp-sec-h">
          <div>
            <h2>Obtenues <span className="section-count">{obtenus.length}</span></h2>
            <p className="small muted mt4">Les étapes déjà franchies dans votre parcours.</p>
          </div>
        </div>
        {obtenus.length > 0 ? (
          <div className="reward-list card">
            {obtenus.map((badge) => (
              <div key={badge.id} className="reward-row reward-row-earned">
                <span className="reward-icon earned"><BadgeSymbole icon={badge.icon} assetSvg={badge.personnalise?.assetSvg} alt={badge.personnalise?.assetAlt ?? badge.name} taille={21} /></span>
                <span className="wrap">
                  <b>{badge.name}</b>
                  {badge.shortText && <small>{badge.shortText}</small>}
                  {badge.emotionText && <span className="xs muted">{badge.emotionText}</span>}
                </span>
                <span className="reward-date"><Icon nom="checkCircle" taille={13} /> {quand(badge.obtenuLeMs)}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="card card-pad reward-empty">
            <span className="reward-icon"><Icon nom="award" taille={21} /></span>
            <p className="small muted">Votre première distinction apparaîtra dès votre première étape réelle.</p>
          </div>
        )}
      </section>

      <section className="reward-section mt24">
        <div className="cp-sec-h">
          <div>
            <h2>À conquérir <span className="section-count">{aConquerir.length}</span></h2>
            <p className="small muted mt4">Continuez à votre rythme : chaque ligne indique le prochain encouragement possible.</p>
          </div>
        </div>
        {aConquerir.length > 0 ? (
          <div className="reward-list card">
            {aConquerir.map((badge) => (
              <div key={badge.id} className="reward-row reward-row-locked">
                <span className="reward-icon locked"><BadgeSymbole icon={badge.icon} assetSvg={badge.personnalise?.assetSvg} alt={badge.personnalise?.assetAlt ?? badge.name} taille={20} /></span>
                <span className="wrap">
                  <b>{badge.name}</b>
                  <small>{badge.description}</small>
                </span>
                <Icon nom="lock" taille={14} />
              </div>
            ))}
          </div>
        ) : (
          <div className="card card-pad reward-empty"><p className="small muted">Toutes les distinctions disponibles sont obtenues.</p></div>
        )}
      </section>
    </>
  );
}

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Icon } from '@/components/campus/Icon';
import { analyseAssistants } from '@/lib/server/assistants';
import { sessionSection } from '@/lib/server/direction-access';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Analyse assistants virtuels — Direction' };

/**
 * ANALYSE DES ASSISTANTS — ce que les assistants ont réellement fait, et ce qui
 * attend une réponse humaine.
 *
 * C'est aussi l'écran qui montre si l'assistant a de quoi répondre : une
 * formation non associée, ou des leçons sans texte, se voient d'un coup d'œil.
 */
export default async function AssistantsPage() {
  const session = await sessionSection('assistants');
  if (!session) redirect('/connexion');

  const analyse = await analyseAssistants(session.db);
  const maximum = Math.max(1, ...analyse.parJour.map((jour) => jour.questions));
  const sansTexte = analyse.baseDeConnaissances.filter((formation) => formation.associee && formation.leconsAvecTexte === 0);

  return (
    <div className="direction-page direction-assistants-page">
      <div className="page-head direction-page-head">
        <div>
          <div className="eyebrow">Pilotage · intelligence pédagogique</div>
          <h1>Analyse assistants virtuels</h1>
          <p>Fréquence de changement entre TOUS les assistants (0 si aucune bascule). Chaque bascule réelle est journalisée avec sa date.</p>
        </div>
        <span className="direction-page-mark"><Icon nom="sparkles" taille={18} /> Chaîne supervisée</span>
      </div>

      <div className="banner info direction-insight-banner mb16" role="status">
        <Icon nom="trend" taille={18} />
        <span>{analyse.basculeDuJour}</span>
      </div>

      <div className="grid g3 mb16 direction-kpi-grid">
        <div className="card direction-stat-card accent-violet">
          <span className="direction-stat-icon"><Icon nom="message" taille={18} /></span>
          <div className="eyebrow">Questions aujourd&apos;hui</div>
          <div className="direction-stat-value">{analyse.questionsAujourdhui}</div>
          <div className="xs muted">{analyse.etudiantsServisAujourdhui} étudiant(s) · {analyse.questionsTrenteJours} sur 30 jours</div>
        </div>
        <div className="card direction-stat-card accent-gold">
          <span className="direction-stat-icon"><Icon nom="shieldCheck" taille={18} /></span>
          <div className="eyebrow">Plafond par étudiant et par jour</div>
          <div className="direction-stat-value">{analyse.plafondParEtudiant}</div>
          <div className="xs muted">C&apos;est ce plafond qui fait tenir l&apos;offre gratuite à 3 000 étudiants.</div>
        </div>
        <div className="card direction-stat-card accent-green">
          <span className="direction-stat-icon"><Icon nom="users" taille={18} /></span>
          <div className="eyebrow">En attente d&apos;une réponse humaine</div>
          <div className="direction-stat-value">{analyse.enAttente.coach}</div>
          <div className="xs muted">
            {analyse.enAttente.iaNonValidee} réponse(s) de l&apos;assistant à valider ·{' '}
            <Link href="/direction/conversations">superviser</Link>
          </div>
        </div>
      </div>

      <section className="card card-pad direction-panel mb16">
        <div className="direction-section-head">
          <div>
            <div className="eyebrow">Routage réel</div>
            <h2>Les fournisseurs, dans l&apos;ordre</h2>
          </div>
          <span className="small muted">Le premier disponible répond</span>
        </div>
        <div className="direction-table-wrap">
          <table className="dv-tbl direction-table">
            <thead>
              <tr>
                <th>Assistant</th>
                <th>Aujourd&apos;hui</th>
                <th>30 jours</th>
                <th>Quota atteint</th>
                <th>Dernière fois</th>
              </tr>
            </thead>
            <tbody>
              {analyse.fournisseurs.map((fournisseur) => (
                <tr key={fournisseur.provider}>
                  <td>
                    <div className="direction-provider-name">
                      <span className={`direction-provider-rank${fournisseur.actif ? ' is-active' : ''}`}>{fournisseur.position}</span>
                      <b className="small">{fournisseur.nom}</b>
                      {fournisseur.actif && <span className="direction-pill is-green">répond</span>}
                      {!fournisseur.cle && <span className="direction-pill is-neutral">clé absente</span>}
                    </div>
                  </td>
                  <td className="small">{fournisseur.requetesAujourdhui}</td>
                  <td className="small">{fournisseur.requetesTrenteJours}</td>
                  <td className="small muted">{fournisseur.joursEpuises} jour(s)</td>
                  <td className="small muted">{fournisseur.dernierEpuisement ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {analyse.actif === null && (
          <div className="banner warn direction-inline-alert mt12" role="status">
            <Icon nom="alert" taille={16} />
            <span>Aucun assistant ne peut répondre en ce moment. Le campus le dit à l&apos;étudiant et transmet la question au coach — il ne fait jamais semblant.</span>
          </div>
        )}
      </section>

      <div className="grid g2 mb16 direction-balanced-grid">
        <section className="card card-pad direction-panel">
          <div className="direction-section-head">
            <div>
              <div className="eyebrow">Volume observé</div>
              <h2>Questions, jour par jour <span className="direction-title-note">30 jours</span></h2>
            </div>
            <Icon nom="chart" taille={20} className="direction-section-icon" />
          </div>
          {analyse.parJour.length === 0 ? (
            <p className="small muted">Aucune question posée pour l&apos;instant.</p>
          ) : (
            <div className="assistant-chart-list">
              {analyse.parJour.map((jour) => (
                <div key={jour.jour} className="assistant-chart-row">
                  <span className="xs faint assistant-chart-date">{jour.jour}</span>
                  <span className="assistant-chart-track">
                    <i style={{ width: `${Math.round((jour.questions / maximum) * 100)}%` }} />
                  </span>
                  <span className="xs assistant-chart-number">{jour.questions}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card card-pad direction-panel">
          <div className="direction-section-head">
            <div>
              <div className="eyebrow">Répartition</div>
              <h2>Où les questions tombent</h2>
            </div>
            <Icon nom="book" taille={20} className="direction-section-icon" />
          </div>
          {analyse.parFormation.length === 0 ? (
            <p className="small muted">Aucune conversation enregistrée pour l&apos;instant.</p>
          ) : (
            <div className="direction-data-list">
              {analyse.parFormation.map((ligne) => (
                <div key={ligne.formation} className="direction-data-row">
                  <span className="small">{ligne.formation}</span>
                  <span className="direction-data-number">{ligne.questions}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card card-pad direction-panel">
        <div className="direction-section-head">
          <div>
            <div className="eyebrow">Périmètre de connaissance</div>
            <h2>Ce que l&apos;assistant a le droit de lire</h2>
          </div>
          <Link className="small direction-panel-link" href="/direction/assistant">Configurer la base <Icon nom="arrowR" taille={14} /></Link>
        </div>
        <p className="small muted mb8">
          Deux conditions, cumulatives : la formation doit être <b>associée</b> à l&apos;assistant, et l&apos;étudiant doit
          y être <b>inscrit</b>. Aucune autre formation ne peut donc fuiter dans une réponse.
        </p>
        {analyse.baseDeConnaissances.length === 0 ? (
          <p className="small muted">Aucune formation créée pour l&apos;instant.</p>
        ) : (
          <div className="direction-table-wrap">
            <table className="dv-tbl direction-table">
              <thead>
                <tr>
                  <th>Formation</th>
                  <th>Associée</th>
                  <th>Leçons</th>
                  <th>Leçons avec du texte</th>
                </tr>
              </thead>
              <tbody>
                {analyse.baseDeConnaissances.map((formation) => (
                  <tr key={formation.titre}>
                    <td className="small">{formation.titre}</td>
                    <td><span className={`direction-pill ${formation.associee ? 'is-green' : 'is-neutral'}`}>{formation.associee ? 'oui' : 'non'}</span></td>
                    <td className="small">{formation.lecons}</td>
                    <td className="small">
                      {formation.leconsAvecTexte}
                      {formation.leconsAvecTexte === 0 && formation.lecons > 0 && (
                        <span className="xs faint"> — sans texte, l’assistant lit surtout les titres</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {sansTexte.length > 0 && (
          <div className="banner warn direction-inline-alert mt12" role="status">
            <Icon nom="alert" taille={16} />
            <span>{sansTexte.length} formation(s) associée(s) n&apos;ont aucune leçon rédigée : l&apos;assistant répondra surtout d&apos;après les titres. C&apos;est votre texte de leçon qui lui donne sa matière.</span>
          </div>
        )}
      </section>
    </div>
  );
}

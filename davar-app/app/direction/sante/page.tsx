import { redirect } from 'next/navigation';
import { Icon } from '@/components/campus/Icon';
import { sessionSection } from '@/lib/server/direction-access';
import { santeTechnique } from '@/lib/server/sante';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Santé technique — Direction' };

function quand(atMs: number | null): string {
  if (!atMs) return 'jamais';
  return new Date(atMs).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function libelleEtat(etat: string): string {
  if (etat === 'relie') return 'relié';
  if (etat === 'en_attente') return 'à relier';
  return 'fermé (voulu)';
}

/**
 * SANTÉ TECHNIQUE — ce qui est réellement branché, et ce que les offres gratuites
 * consomment. Aucun secret n'y apparaît : seulement « configuré » ou « en attente ».
 *
 * C'est l'écran qui répond à « est-ce que tout est branché ? » — et qui le dit
 * franchement quand une pièce manque encore, plutôt que de le laisser croire.
 */
export default async function SantePage() {
  const session = await sessionSection('sante');
  if (!session) redirect('/connexion');

  const etat = await santeTechnique(session.db);
  const enAttente = etat.services.filter((service) => service.etat === 'en_attente');
  const relies = etat.services.filter((service) => service.etat === 'relie').length;
  const tousRelies = enAttente.length === 0;

  return (
    <div className="direction-page direction-health-page">
      <div className="page-head direction-page-head">
        <div>
          <div className="eyebrow">Pilotage · observabilité</div>
          <h1>Santé technique</h1>
          <p>Utilisation réelle des passerelles : appels, webhooks, chronologie des bascules. Aucune donnée financière.</p>
        </div>
        <span className="direction-page-mark"><Icon nom="shieldCheck" taille={18} /> Données réelles</span>
      </div>

      <div className={`banner ${tousRelies ? 'ok' : 'warn'} health-banner mb16`} role="status">
        <Icon nom={tousRelies ? 'checkCircle' : 'alert'} taille={18} />
        <span className="health-banner-copy">
          <b>{tousRelies ? 'Tout ce qui doit être branché l’est.' : `${enAttente.length} service${enAttente.length > 1 ? 's' : ''} reste${enAttente.length > 1 ? 'nt' : ''} à relier.`}</b>
          <small>
            {tousRelies
              ? 'Base, stockage, e-mails, mots de passe et assistants sont suivis sans exposer de secret.'
              : enAttente.map((service) => service.nom).join(' · ')}
          </small>
        </span>
        <span className="health-banner-count"><b>{relies}</b><small>/{etat.services.length} services reliés</small></span>
      </div>

      <section className="card card-pad health-panel mb16">
        <div className="direction-section-head">
          <div>
            <div className="eyebrow">Branchements</div>
            <h2>Services</h2>
          </div>
          <span className="small muted">Statut vérifié à l’ouverture de cette page</span>
        </div>
        <div className="health-service-list">
          {etat.services.map((service) => (
            <div key={service.cle} className="health-service-item">
              <span className={`health-service-status is-${service.etat}`}>
                <i /> {libelleEtat(service.etat)}
              </span>
              <div className="wrap">
                <b>{service.nom}</b>
                <div className="small muted mt4">{service.detail}</div>
              </div>
              <Icon nom={service.etat === 'relie' ? 'checkCircle' : service.etat === 'en_attente' ? 'clock' : 'shield'} taille={17} className="health-service-icon" />
            </div>
          ))}
        </div>
      </section>

      <div className="grid g2 mb16 direction-balanced-grid">
        <section className="card card-pad health-panel">
          <div className="direction-section-head">
            <div>
              <div className="eyebrow">Protection des offres gratuites</div>
              <h2>Quotas du jour</h2>
            </div>
            <Icon nom="wallet" taille={20} className="direction-section-icon" />
          </div>
          <p className="small muted mb8">
            « Les quotas se protègent, ils ne se dépensent pas. » Ces compteurs viennent des offres gratuites réellement configurées.
          </p>
          <div className="health-table-wrap">
            <table className="dv-tbl health-table">
              <thead>
                <tr>
                  <th>Enveloppe</th>
                  <th>Consommé</th>
                  <th>État</th>
                </tr>
              </thead>
              <tbody>
                {etat.quotas.map((quota) => (
                  <tr key={quota.bucket}>
                    <td className="small">
                      {quota.bucket}
                      <div className="xs faint">{quota.period === 'day' ? 'par jour' : 'par mois'}</div>
                    </td>
                    <td className="small health-quota-value">
                      {quota.used.toLocaleString('fr-FR')} <span className="faint">/ {quota.limit.toLocaleString('fr-FR')}</span>
                    </td>
                    <td>
                      <span className={`health-quota-status is-${quota.verdict}`}>
                        {quota.verdict === 'ok' ? 'large' : quota.verdict === 'warning' ? 'à surveiller' : quota.verdict === 'critical' ? 'presque plein' : 'plein'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card card-pad health-panel">
          <div className="direction-section-head">
            <div>
              <div className="eyebrow">Journal de fonctionnement</div>
              <h2>Traces réelles</h2>
            </div>
            <Icon nom="chart" taille={20} className="direction-section-icon" />
          </div>
          <p className="small muted mb8">Ce qui a réellement été enregistré, jamais une estimation.</p>
          <div className="health-trace-list">
            {etat.traces.map((trace) => (
              <div key={trace.nom} className="health-trace-item">
                <span className="health-trace-icon"><Icon nom="dot" taille={12} /></span>
                <span className="wrap small">{trace.nom}</span>
                <span className="small muted health-trace-value">{trace.total.toLocaleString('fr-FR')} · {quand(trace.dernierMs)}</span>
              </div>
            ))}
          </div>
          <div className="divider" />
          <div className="direction-section-head health-assistants-head">
            <div>
              <div className="eyebrow">Chaîne de réponse</div>
              <h3>Assistants</h3>
            </div>
            <span className="xs faint">Clés jamais affichées</span>
          </div>
          <div className="health-assistant-list">
            {etat.fournisseurs.map((fournisseur) => (
              <div key={fournisseur.provider} className="health-assistant-item">
                <span className={`health-assistant-rank${fournisseur.actif ? ' is-active' : ''}`}>{fournisseur.position}</span>
                <div className="wrap">
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <b className="small">{fournisseur.nom}</b>
                    {fournisseur.actif && <span className="direction-pill is-green">répond</span>}
                  </div>
                  <div className="xs faint">
                    {fournisseur.requetesAujourdhui} question(s) aujourd’hui · {fournisseur.requetesTrenteJours} sur 30 jours
                    {fournisseur.joursEpuises > 0 ? ` · quota atteint ${fournisseur.joursEpuises} jour(s)` : ''}
                  </div>
                </div>
                <span className={`health-key-state ${fournisseur.cle ? 'is-ready' : 'is-missing'}`}>
                  <i /> {fournisseur.cle ? 'clé posée' : 'clé absente'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="card card-pad health-panel health-database-panel">
        <div className="direction-section-head">
          <div>
            <div className="eyebrow">Fondation</div>
            <h2>La base</h2>
          </div>
          <span className="health-database-count"><b>{etat.base.tables}</b> tables</span>
        </div>
        <p className="small muted">
          {etat.base.tables} tables · {etat.base.migrations} migration(s) appliquée(s)
          {etat.base.derniereMigration ? ` · dernière : ${etat.base.derniereMigration}` : ''}
        </p>
      </section>
    </div>
  );
}

import { redirect } from 'next/navigation';
import { ApparenceAdmin } from '@/components/direction/ApparenceAdmin';
import { MotivationsAdmin } from '@/components/direction/MotivationsAdmin';
import { PaiementAdmin } from '@/components/direction/PaiementAdmin';
import { ReglagesAdmin } from '@/components/direction/ReglagesAdmin';
import { sessionProprietaire } from '@/lib/server/direction-access';
import { apparenceChoisie } from '@/lib/server/apparence';
import { lireReglages, reglagesSansSecrets } from '@/lib/server/settings';
import { lireClesPaiement } from '@/lib/server/paiement';
import { lireMotivations } from '@/lib/server/motivations';
import { abonnements, totalParPlateforme } from '@/lib/server/social';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Configuration — Direction' };

/** RÉGLAGES — les contacts, les réseaux et le bandeau d'annonce du campus. */
export default async function ReglagesPage() {
  const proprietaire = await sessionProprietaire();
  if (!proprietaire) redirect('/direction');
  const [reglages, apparence, suivis, totaux, motivations, paiement] = await Promise.all([
    lireReglages(proprietaire.db),
    apparenceChoisie(proprietaire.db),
    abonnements(proprietaire.db, 100),
    totalParPlateforme(proprietaire.db),
    lireMotivations(proprietaire.db),
    lireClesPaiement(proprietaire.db),
  ]);
  const reglagesClient = reglagesSansSecrets(reglages);
  const paiementInitial = {
    ...reglagesClient,
    'paiement.fedapay.actif': reglages['paiement.fedapay.actif'] ?? '0',
    'paiement.fedapay.environnement': paiement.environnement ?? 'sandbox',
    'paiement.fedapay.environnementConfigure': paiement.environnement ? '1' : '0',
    'paiement.fedapay.cleConfiguree': paiement.cle ? '1' : '0',
    'paiement.fedapay.publiqueConfiguree': paiement.clePublique ? '1' : '0',
    'paiement.fedapay.webhookConfigure': paiement.secretWebhook ? '1' : '0',
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 style={{ fontSize: 19 }}>Configuration</h1>
          <p>Identité visuelle, paramètres généraux, intégrations, notifications et sécurité.</p>
        </div>
      </div>
      <ApparenceAdmin paletteInitiale={apparence.palette} couleursInitiales={apparence.couleurs} />
      <div className="mt16" />
      <ReglagesAdmin initiaux={reglagesClient} />

      <div className="mt16" />
      <PaiementAdmin initiaux={paiementInitial} />

      <div className="mt16" />
      <MotivationsAdmin initial={motivations} />

      <div className="card card-pad mt16">
        <h3 className="mb4">Contrôle des abonnements</h3>
        <p className="small muted mb16">
          Aucune plateforme ne permet de vérifier un abonnement : ce sont les confirmations de vos étudiants, horodatées
          à la seconde, qui font foi.
        </p>
        {totaux.length > 0 && (
          <div className="row" style={{ gap: 16, flexWrap: 'wrap', marginBottom: 10 }}>
            {totaux.map((total) => (
              <span key={total.plateforme} className="small">
                <b>{total.total}</b> <span className="muted">{total.plateforme}</span>
              </span>
            ))}
          </div>
        )}
        {suivis.length === 0 ? (
          <p className="small muted">Aucune confirmation d’abonnement pour l’instant.</p>
        ) : (
          suivis.map((ligne, index) => (
            <div key={`${ligne.courriel}-${ligne.plateforme}-${index}`} className="row between small" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' }}>
              <span>
                <b>{ligne.etudiant}</b> <span className="xs faint">{ligne.courriel}</span>
              </span>
              <span className="xs muted">
                {ligne.plateforme} · {new Date(ligne.atMs).toLocaleString('fr-FR')}
              </span>
            </div>
          ))
        )}
      </div>
    </>
  );
}

import { notFound, redirect } from 'next/navigation';
import { ApparenceAdmin } from '@/components/direction/ApparenceAdmin';
import { MotivationsAdmin } from '@/components/direction/MotivationsAdmin';
import { PaiementAdmin } from '@/components/direction/PaiementAdmin';
import { ReglagesAdmin } from '@/components/direction/ReglagesAdmin';
import { EnTeteReglagesDirection, NavigationReglages } from '@/components/direction/NavigationReglages';
import { sessionProprietaire } from '@/lib/server/direction-access';
import { apparenceChoisie } from '@/lib/server/apparence';
import { lireReglages, reglagesSansSecrets } from '@/lib/server/settings';
import { lireClesPaiement } from '@/lib/server/paiement';
import { lireMotivations } from '@/lib/server/motivations';
import { abonnements, totalParPlateforme } from '@/lib/server/social';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Paramètres — Direction' };

const RUBRIQUES = {
  apparence: { titre: 'Apparence', description: 'Identité visuelle et palette du campus.' },
  campus: { titre: 'Réglages du campus', description: 'Contacts, e-mails, réseaux et messages affichés.' },
  paiements: { titre: 'Paiements', description: 'Configuration des intégrations de paiement.' },
  motivations: { titre: 'Motivations', description: 'Messages et rendez-vous proposés aux étudiants.' },
  abonnements: { titre: 'Contrôle des abonnements', description: 'Confirmations d’abonnement reçues des étudiants.' },
} as const;
type Rubrique = keyof typeof RUBRIQUES;

export default async function ReglagesPage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const proprietaire = await sessionProprietaire();
  if (!proprietaire) redirect('/direction');
  const params = await searchParams;
  const section = params.section;

  if (!section) {
    return (
      <>
        <div className="page-head settings-page-head">
          <div>
            <div className="eyebrow mb8">Système</div>
            <h1 style={{ fontSize: 19 }}>Paramètres</h1>
            <p>Chaque rubrique s’ouvre sur une page de réglage distincte.</p>
          </div>
        </div>
        <NavigationReglages />
      </>
    );
  }
  if (!(section in RUBRIQUES)) notFound();
  const rubrique = RUBRIQUES[section as Rubrique];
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
    'paiement.fedapay.cleConfiguree': paiement.cle ? '1' : '0',
    'paiement.fedapay.publiqueConfiguree': paiement.clePublique ? '1' : '0',
    'paiement.fedapay.webhookConfigure': paiement.secretWebhook ? '1' : '0',
  };

  return (
    <>
      <EnTeteReglagesDirection titre={rubrique.titre} description={rubrique.description} />
      <div className="direction-settings-detail">
        {section === 'apparence' && <ApparenceAdmin paletteInitiale={apparence.palette} couleursInitiales={apparence.couleurs} />}
        {section === 'campus' && <ReglagesAdmin initiaux={reglagesClient} />}
        {section === 'paiements' && <PaiementAdmin initiaux={paiementInitial} />}
        {section === 'motivations' && <MotivationsAdmin initial={motivations} />}
        {section === 'abonnements' && (
          <div className="settings-group direction-subscriptions">
            <p className="small muted settings-intro">
              Aucune plateforme ne permet de vérifier un abonnement : ce sont les confirmations de vos étudiants, horodatées à la seconde, qui font foi.
            </p>
            {totaux.length > 0 && (
              <div className="direction-subscription-totals">
                {totaux.map((total) => <span key={total.plateforme} className="small"><b>{total.total}</b> <span className="muted">{total.plateforme}</span></span>)}
              </div>
            )}
            {suivis.length === 0 ? (
              <p className="small muted">Aucune confirmation d’abonnement pour l’instant.</p>
            ) : (
              <div className="direction-subscription-list">
                {suivis.map((ligne, index) => (
                  <div key={`${ligne.courriel}-${ligne.plateforme}-${index}`} className="direction-subscription-row">
                    <span><b>{ligne.etudiant}</b> <span className="xs faint">{ligne.courriel}</span></span>
                    <span className="xs muted">{ligne.plateforme} · {new Date(ligne.atMs).toLocaleString('fr-FR')}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

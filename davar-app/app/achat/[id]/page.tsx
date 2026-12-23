import { notFound } from 'next/navigation';
import { Commande } from '@/components/campus/Commande';
import { currentSession } from '@/lib/server/auth';
import { lireFormationPubliee } from '@/lib/server/campus';
import {
  attribuerApresPaiement,
  lireIntention,
  lireIntentionParReferenceFedaPay,
  verifierTransactionFedaPay,
} from '@/lib/server/paiement';
import { sensitiveSecurityConfig } from '@/lib/server/security';
import { openDb } from '@/lib/server/turso';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Acheter une formation — Davar Académie' };

type EtatRetour = 'confirme' | 'refuse' | 'attente' | null;

function parametre(valeur: string | string[] | undefined): string {
  return typeof valeur === 'string' ? valeur.trim() : '';
}

function paiementRefuse(statut: string): boolean {
  return ['canceled', 'cancelled', 'failed', 'declined', 'refunded'].includes(statut.toLowerCase());
}

/**
 * URL publique donnée aux pages externes : `/achat/<identifiant-public>`.
 * L'identifiant est seulement celui de la formation ; le prix et l'accès sont
 * toujours relus côté serveur.
 */
export default async function AchatPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ transaction_id?: string; status?: string }>;
}) {
  const session = await currentSession();
  const db = session?.db ?? (await openDb());
  const { id } = await params;
  const formation = await lireFormationPubliee(db, id);
  if (!formation) notFound();

  const retour = await searchParams;
  const transactionId = parametre(retour.transaction_id);
  let etatRetour: EtatRetour = null;
  let etapeInitiale: 1 | 2 | 3 = 1;
  let nom = session?.reel.displayName ?? '';
  let email = session?.reel.email ?? '';

  if (transactionId && /^\d+$/.test(transactionId)) {
    const verification = await verifierTransactionFedaPay(db, transactionId);
    if (!verification.ok) {
      etatRetour = paiementRefuse(parametre(retour.status)) ? 'refuse' : 'attente';
    } else {
      const intention = verification.reference
        ? await lireIntention(db, verification.reference)
        : verification.providerRef
          ? await lireIntentionParReferenceFedaPay(db, verification.providerRef)
          : null;
      const cohérente = Boolean(
        intention &&
          intention.provider === 'fedapay' &&
          intention.trainingId === id &&
          intention.montantCfa === verification.montant &&
          intention.devise === verification.devise &&
          (!intention.providerRef || !verification.providerRef || intention.providerRef === verification.providerRef)
      );

      // Une personne connectée ne peut pas utiliser l'URL de retour d'un autre
      // compte pour provoquer une attribution visible dans son campus. Le
      // webhook, lui, traitera toujours l'intention de son véritable acheteur.
      const appartient =
        !session?.reel || !intention?.userId || intention.userId === session.reel.id;
      if (cohérente && appartient && intention) {
        const resultat = await attribuerApresPaiement(db, {
          provider: 'fedapay',
          eventId: `transaction.approved:${verification.providerRef ?? transactionId}`,
          intentionId: intention.id,
          providerRef: verification.providerRef ?? transactionId,
          montant: verification.montant ?? 0,
          devise: verification.devise ?? 'XOF',
        });
        if (resultat === 'attribue' || resultat === 'deja') {
          etapeInitiale = 3;
          etatRetour = 'confirme';
          if (!session?.reel) {
            nom = intention.buyerDisplayName ?? '';
            email = intention.buyerEmail ?? '';
          }
        } else {
          etatRetour = 'attente';
        }
      } else {
        etatRetour = 'attente';
      }
    }
  }

  const connecte = Boolean(session?.reel && !session.vueTest);
  const dejaAcquise = connecte
    ? (
        await db.execute({
          sql: 'SELECT 1 FROM enrollments WHERE user_id = ? AND training_id = ? LIMIT 1',
          args: [session!.reel.id, id],
        })
      ).rows.length > 0
    : false;
  const security = sensitiveSecurityConfig();

  return (
    <main style={{ minHeight: '100vh', padding: '32px 18px 64px' }}>
      <Commande
        formation={{ id: formation.id, title: formation.title, prixCfa: formation.prixCfa }}
        nom={nom}
        email={email}
        connecte={connecte}
        dejaAcquise={dejaAcquise}
        etapeInitiale={etapeInitiale}
        retourPaiement={etatRetour}
        turnstileSiteKey={security.turnstileSiteKey}
        turnstileRequired={security.turnstileRequired}
      />
    </main>
  );
}

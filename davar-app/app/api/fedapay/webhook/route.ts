import { jsonNoStore, readBoundedText } from '@/lib/server/http';
import {
  attribuerApresPaiement,
  lireClesPaiement,
  verifierSignatureFedaPay,
  verifierTransactionFedaPay,
} from '@/lib/server/paiement';
import { openDb } from '@/lib/server/turso';

export const dynamic = 'force-dynamic';

/**
 * Webhook FedaPay : preuve directe du fournisseur, signature vérifiée sur le
 * corps brut, relecture serveur de la transaction puis attribution idempotente.
 * La fermeture de l'onglet de retour n'empêche donc jamais le rattachement.
 */
export async function POST(request: Request) {
  const payload = await readBoundedText(request, 64 * 1024);
  if (payload === null) return jsonNoStore({ error: 'payload_too_large' }, 413);

  const db = await openDb();
  const cles = await lireClesPaiement(db);
  if (!cles.actif || !cles.secretWebhook) return jsonNoStore({ error: 'webhook_non_configure' }, 503);

  const signature = request.headers.get('x-fedapay-signature') ?? request.headers.get('x-feda-signature');
  if (!(await verifierSignatureFedaPay(payload, signature, cles.secretWebhook)))
    return jsonNoStore({ error: 'signature_refusee' }, 401);

  let evenement: Record<string, unknown>;
  try {
    const decode = JSON.parse(payload) as unknown;
    evenement = decode !== null && typeof decode === 'object' && !Array.isArray(decode)
      ? (decode as Record<string, unknown>)
      : {};
  } catch {
    return jsonNoStore({ error: 'payload_invalide' }, 400);
  }
  const nom = texte(evenement.name) ?? texte(evenement.event) ?? texte(evenement.type) ?? '';
  if (!['transaction.approved', 'transaction.transferred'].includes(nom))
    return jsonNoStore({ ok: true, ignore: true });

  const entite = objetEvenement(evenement);
  const transactionId = idEvenement(entite);
  if (!transactionId) return jsonNoStore({ ok: true, ignore: true });

  // Un webhook signé indique un événement, pas à lui seul le montant final.
  // FedaPay est relu avant toute écriture de droit.
  const verification = await verifierTransactionFedaPay(db, transactionId);
  if (!verification.ok || !verification.reference || verification.montant === null || !verification.devise)
    return jsonNoStore({ ok: true, verifie: false });

  const resultat = await attribuerApresPaiement(db, {
    provider: 'fedapay',
    eventId: `${nom}:${verification.providerRef ?? transactionId}`,
    intentionId: verification.reference,
    providerRef: verification.providerRef ?? transactionId,
    montant: verification.montant,
    devise: verification.devise,
  });
  return jsonNoStore({ ok: true, resultat });
}

function texte(valeur: unknown): string | null {
  return typeof valeur === 'string' && valeur.trim() ? valeur.trim() : null;
}

function objetEvenement(evenement: Record<string, unknown>): Record<string, unknown> {
  const candidat = evenement.entity ?? evenement.data ?? evenement.transaction;
  if (candidat && typeof candidat === 'object' && !Array.isArray(candidat)) return candidat as Record<string, unknown>;
  return {};
}

function idEvenement(entite: Record<string, unknown>): string | null {
  const valeur = entite.id ?? entite.transaction_id;
  if (typeof valeur === 'number' && Number.isSafeInteger(valeur)) return String(valeur);
  if (typeof valeur === 'string' && /^\d+$/.test(valeur)) return valeur;
  return null;
}

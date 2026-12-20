import { jsonNoStore } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

/** Flutterwave est historique et volontairement fermé : FedaPay est la seule voie active. */
export async function POST() {
  return jsonNoStore({ error: 'provider_desactive' }, 410);
}

import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Commande — Davar Académie Campus' };

/**
 * Compatibilité des anciens liens connectés. Le parcours réel est désormais
 * public (`/achat/<formation>`), afin qu'une page de vente externe puisse y
 * envoyer un visiteur sans session préalable.
 */
export default async function CheckoutCompatPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const suffix = new URLSearchParams();
  for (const [cle, valeur] of Object.entries(query)) {
    if (typeof valeur === 'string') suffix.set(cle, valeur);
    else if (Array.isArray(valeur) && valeur[0]) suffix.set(cle, valeur[0]);
  }
  const destination = `/achat/${encodeURIComponent(id)}${suffix.toString() ? `?${suffix.toString()}` : ''}`;
  redirect(destination);
}

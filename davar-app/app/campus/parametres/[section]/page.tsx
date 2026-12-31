import { notFound, redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

const SECTIONS_PARAMETRES = new Set([
  'apparence',
  'notifications',
  'securite',
  'coordonnees',
  'appareils',
  'assistance',
]);

/**
 * Compatibilité des anciens favoris : les réglages ne sont plus des écrans
 * autonomes. Toute ancienne URL revient vers l’unique espace Paramètres et
 * sélectionne le groupe demandé dans la page.
 */
export default async function ParametreDetailPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!SECTIONS_PARAMETRES.has(section)) notFound();
  redirect(`/campus/parametres#parametres-${section}`);
}

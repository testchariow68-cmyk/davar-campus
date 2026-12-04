import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

/** Ancien lien conservé pour les favoris : l'activité vit désormais dans deux onglets unifiés. */
export default function AncienneActivitePage() {
  redirect('/direction/activites?onglet=etudiants');
}

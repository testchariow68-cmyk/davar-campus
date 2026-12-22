import { redirect } from 'next/navigation';
import { DecisionsListe } from '@/components/direction/DecisionsListe';
import { sessionSection } from '@/lib/server/direction-access';
import { devoirsEnAttente } from '@/lib/server/pedagogie';
import { etudiantsAutorisesPourStaff, lireRoles } from '@/lib/server/equipe';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Évaluations — Direction' };

function quand(atMs: number): string {
  return new Date(atMs).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** DEVOIRS — les évaluations ouvertes rendues par les étudiants, à corriger à la main. */
export default async function DevoirsPage() {
  const proprietaire = await sessionSection('devoirs');
  if (!proprietaire) redirect('/direction');
  const roles = proprietaire.reel.role === 'staff' ? await lireRoles(proprietaire.db, proprietaire.reel.id) : [];
  const studentIds = proprietaire.reel.role === 'staff'
    ? await etudiantsAutorisesPourStaff(proprietaire.db, proprietaire.reel.id, roles)
    : undefined;
  const devoirs = await devoirsEnAttente(proprietaire.db, 60, { studentIds });

  return (
    <>
      <div className="page-head">
        <div>
          <h1 style={{ fontSize: 19 }}>Évaluations</h1>
          <p>Bloquantes par conception : score minimum ou validation humaine. Un refus ou une nouvelle tentative est toujours accompagnée d’une explication.</p>
        </div>
      </div>

      <DecisionsListe
        elements={devoirs.map((devoir) => ({
          id: devoir.id,
          titre: `${devoir.etudiant} — ${devoir.evaluation}`,
          sousTitre: `${devoir.formation} · ${devoir.courriel}`,
          detail: devoir.note,
          meta: devoir.statut === 'pending' ? `rendu le ${quand(devoir.atMs)}` : 'repris à rendre',
          statut: devoir.statut,
          genre: 'devoir' as const,
        }))}
      />
    </>
  );
}

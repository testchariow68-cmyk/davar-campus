import { AnnulerCodeSecret } from '@/components/AnnulerCodeSecret';
import { lireAnnulationCodeSecret } from '@/lib/server/profil';
import { openDb } from '@/lib/server/turso';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sécurité du code PIN — Davar Académie Campus' };

/** Page de confirmation ouverte depuis l’e-mail : aucun changement sur simple GET. */
export default async function AnnulerCodePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  let etat: Awaited<ReturnType<typeof lireAnnulationCodeSecret>> = null;
  if (typeof token === 'string') {
    try {
      const db = await openDb();
      etat = await lireAnnulationCodeSecret(db, token);
    } catch {
      etat = null;
    }
  }

  return <AnnulerCodeSecret token={typeof token === 'string' ? token : ''} nom={etat?.nom ?? null} valide={Boolean(etat)} />;
}

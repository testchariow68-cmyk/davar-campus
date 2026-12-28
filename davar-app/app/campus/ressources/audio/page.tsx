import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Audios — Davar Académie Campus' };

/** Compatibilité des anciens liens : la bibliothèque possède une seule page et un filtre interne. */
export default function MesAudiosPage() {
  redirect('/campus/ressources?categorie=audio');
}

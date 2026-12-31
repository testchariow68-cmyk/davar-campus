'use client';

import { usePathname } from 'next/navigation';

const TITRES: Record<string, string> = {
  '/direction': 'Vue d’ensemble',
  '/direction/analytics': 'Analytics',
  '/direction/sante': 'Santé technique',
  '/direction/assistants': 'Analyse assistants virtuels',
  '/direction/badges': 'Badges & distinctions',
  '/direction/activite': 'Activités',
  '/direction/formations': 'Formations',
  '/direction/ressources': 'Bibliothèque',
  '/direction/exercices': 'Exercices',
  '/direction/devoirs': 'Évaluations',
  '/direction/etudiants': 'Étudiants',
  '/direction/conversations': 'Conversations',
  '/direction/avis': 'Avis',
  '/direction/certificats': 'Certifications',
  '/direction/recompenses': 'Récompenses',
  '/direction/ventes': 'Ventes',
  '/direction/exports': 'Exports',
  '/direction/cycle-de-vie': 'Cycle de vie',
  '/direction/assistant': 'Assistant virtuel',
  '/direction/emails': 'E-mails',
  '/direction/activites': 'Activités',
  '/direction/equipe': 'Équipe',
  '/direction/vues-test': 'Vues de test',
  '/direction/reglages': 'Paramètres',
};

/** Titre synchronisé avec le lien staff réellement ouvert. */
export function DirectionHeading({
  estProprietaire,
  roles = [],
}: {
  estProprietaire: boolean;
  /** Libellés des fonctions réellement portées par ce membre, jamais ceux d'un autre. */
  roles?: string[];
}) {
  const chemin = usePathname() ?? '/direction';
  const titre = Object.keys(TITRES)
    .filter((route) => route === '/direction' ? chemin === route : chemin.startsWith(route))
    .sort((a, b) => b.length - a.length)[0];
  const libelleEspace = estProprietaire ? 'Super Admin' : roles.length ? `Équipe · ${roles.join(' · ')}` : 'Équipe';

  return (
    <h2>
      {TITRES[titre ?? '/direction'] ?? 'Centre de contrôle'}
      <span
        className={`badge ${estProprietaire ? 'b-gold' : 'b-violet'}`}
        style={{ marginLeft: 8 }}
        title={estProprietaire ? 'Accès complet du propriétaire' : 'Périmètre visible selon vos fonctions d’équipe'}
      >
        {libelleEspace}
      </span>
    </h2>
  );
}

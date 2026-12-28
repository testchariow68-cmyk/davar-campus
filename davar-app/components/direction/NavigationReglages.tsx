import Link from 'next/link';
import { Icon, type NomIcone } from '@/components/campus/Icon';

type EntreeDirection = { section: string; titre: string; description: string; icone: NomIcone };

export const ENTREES_REGLAGES_DIRECTION: EntreeDirection[] = [
  { section: 'apparence', titre: 'Apparence', description: 'Palette et identité visuelle', icone: 'sun' },
  { section: 'campus', titre: 'Réglages du campus', description: 'Contacts, e-mails, réseaux et bandeau', icone: 'settings' },
  { section: 'paiements', titre: 'Paiements', description: 'Clés et environnement de paiement', icone: 'card' },
  { section: 'motivations', titre: 'Motivations', description: 'Messages et rendez-vous du campus', icone: 'sparkles' },
  { section: 'abonnements', titre: 'Contrôle des abonnements', description: 'Confirmations reçues des étudiants', icone: 'checkCircle' },
];

export function NavigationReglages({ compact = false }: { compact?: boolean }) {
  return (
    <nav className={`direction-settings-navigation${compact ? ' compact' : ''}`} aria-label="Navigation des paramètres de la direction">
      {ENTREES_REGLAGES_DIRECTION.map((entree) => (
        <Link className="direction-settings-item" href={`/direction/reglages?section=${entree.section}`} key={entree.section}>
          <span className="settings-navigation-icon" aria-hidden="true"><Icon nom={entree.icone} taille={17} /></span>
          <span className="settings-navigation-copy"><b>{entree.titre}</b><small>{entree.description}</small></span>
          <Icon nom="chevR" taille={15} />
        </Link>
      ))}
    </nav>
  );
}

export function EnTeteReglagesDirection({ titre, description }: { titre: string; description?: string }) {
  return (
    <div className="settings-detail-head direction-settings-detail-head">
      <Link className="settings-back" href="/direction/reglages"><Icon nom="chevL" taille={15} /> Paramètres</Link>
      <h2>{titre}</h2>
      {description && <p>{description}</p>}
    </div>
  );
}

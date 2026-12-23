'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type NomIcone } from './Icon';

type EntreeReglage = {
  href: string;
  titre: string;
  description: string;
  icone: NomIcone;
};

export const ENTREES_PARAMETRES: EntreeReglage[] = [
  { href: '/campus/parametres/apparence', titre: 'Apparence', description: 'Thème et taille de l’affichage', icone: 'sun' },
  { href: '/campus/parametres/notifications', titre: 'Notifications', description: 'Alertes du campus et messages', icone: 'bell' },
  { href: '/campus/parametres/securite', titre: 'Sécurité', description: 'Empreinte de cet appareil', icone: 'shield' },
  { href: '/campus/parametres/coordonnees', titre: 'Pays et téléphone', description: 'Coordonnées utiles au compte', icone: 'phone' },
  { href: '/campus/parametres/appareils', titre: 'Appareils', description: 'Connexions et ajout par QR', icone: 'globe' },
  { href: '/campus/parametres/assistance', titre: 'Assistance', description: 'Discussion, appel et signalement', icone: 'headset' },
];

export function NavigationParametres({ compact = false }: { compact?: boolean }) {
  const chemin = usePathname() ?? '/campus/parametres';
  return (
    <nav className={`settings-navigation${compact ? ' settings-navigation-compact' : ''}`} aria-label="Navigation des paramètres">
      {ENTREES_PARAMETRES.map((entree) => {
        const active = chemin === entree.href;
        return (
          <Link className={`settings-navigation-item${active ? ' active' : ''}`} href={entree.href} key={entree.href} aria-current={active ? 'page' : undefined}>
            <span className="settings-navigation-icon" aria-hidden="true"><Icon nom={entree.icone} taille={17} /></span>
            <span className="settings-navigation-copy">
              <b>{entree.titre}</b>
              <small>{entree.description}</small>
            </span>
            <Icon nom="chevR" taille={15} />
          </Link>
        );
      })}
    </nav>
  );
}

export function EnTeteParametre({ titre, description }: { titre: string; description?: string }) {
  return (
    <div className="settings-detail-head">
      <Link className="settings-back" href="/campus/parametres">
        <Icon nom="chevL" taille={15} /> Paramètres
      </Link>
      <h2>{titre}</h2>
      {description && <p>{description}</p>}
    </div>
  );
}

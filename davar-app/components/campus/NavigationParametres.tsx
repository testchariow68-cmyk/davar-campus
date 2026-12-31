'use client';

import Link from 'next/link';
import { Icon, type NomIcone } from './Icon';

type EntreeReglage = {
  href: string;
  titre: string;
  description: string;
  icone: NomIcone;
  ton: string;
};

/**
 * Les réglages forment une seule page. Ces entrées servent de sommaire par
 * thème et amènent vers les groupes de la page, sans créer une seconde zone
 * de réglages.
 */
export const ENTREES_PARAMETRES: EntreeReglage[] = [
  { href: '/campus/parametres#parametres-apparence', titre: 'Apparence', description: 'Thème et taille de l’affichage', icone: 'sun', ton: 'apparence' },
  { href: '/campus/parametres#parametres-notifications', titre: 'Notifications', description: 'Alertes du campus et messages', icone: 'bell', ton: 'notifications' },
  { href: '/campus/parametres#parametres-securite', titre: 'Sécurité', description: 'Empreinte, code secret et protection', icone: 'shield', ton: 'securite' },
  { href: '/campus/parametres#parametres-coordonnees', titre: 'Pays et téléphone', description: 'Coordonnées utiles au compte', icone: 'phone', ton: 'coordonnees' },
  { href: '/campus/parametres#parametres-appareils', titre: 'Appareils', description: 'Connexions et ajout par QR', icone: 'globe', ton: 'appareils' },
  { href: '/campus/parametres#parametres-assistance', titre: 'Assistance', description: 'Discussion, WhatsApp et appel', icone: 'headset', ton: 'assistance' },
];

export function NavigationParametres({ compact = false, assistance = true }: { compact?: boolean; assistance?: boolean }) {
  const entrees = assistance ? ENTREES_PARAMETRES : ENTREES_PARAMETRES.filter((entree) => entree.ton !== 'assistance');
  return (
    <nav className={`settings-navigation${compact ? ' settings-navigation-compact' : ''}`} aria-label="Thèmes des paramètres">
      {entrees.map((entree) => (
        <Link className={`settings-navigation-item settings-theme-link settings-theme-link-${entree.ton}`} href={entree.href} key={entree.href}>
          <span className="settings-navigation-icon" aria-hidden="true"><Icon nom={entree.icone} taille={17} /></span>
          <span className="settings-navigation-copy">
            <b>{entree.titre}</b>
            <small>{entree.description}</small>
          </span>
          <Icon nom="chevD" taille={15} />
        </Link>
      ))}
    </nav>
  );
}

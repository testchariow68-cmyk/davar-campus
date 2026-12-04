'use client';

import { useEffect, useState } from 'react';
import { Icon } from './Icon';

/**
 * Bouton de thème et bascule clair/sombre — même geste que le prototype :
 * l'icône annonce le mode vers lequel on bascule, et le choix est mémorisé sous
 * la clé `davar_theme` (la clé du prototype, pour rester compatible).
 */
export function ThemeButton({ variante = 'barre' }: { variante?: 'barre' | 'rail' | 'mobile' } = {}) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    const actuel = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    setTheme(actuel);
  }, []);

  function basculer() {
    const suivant = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = suivant;
    try {
      localStorage.setItem('davar_theme', suivant);
    } catch {
      /* stockage bloqué : le thème reste celui de la session */
    }
    setTheme(suivant);
  }

  const libelle = `Mode ${theme === 'dark' ? 'clair' : 'sombre'}`;
  // Le thème reste à sa place dans le rail du campus : on renforce simplement
  // son aspect de contrôle, son intitulé et son annonce aux lecteurs d’écran.
  const classe = variante === 'rail' ? 'rail-ico rail-theme' : variante === 'mobile' ? 'icon-btn d-lg-none' : 'icon-btn';

  return (
    <button
      type="button"
      className={classe}
      onClick={basculer}
      title={`${libelle} — cliquer pour changer`}
      aria-label={`${libelle} — cliquer pour changer le thème`}
      aria-pressed={theme === 'light'}
    >
      <Icon nom={theme === 'dark' ? 'sun' : 'moon'} taille={variante === 'rail' ? 18 : 17} />
      <span className={variante === 'rail' ? 'theme-visible-label' : 'theme-visible-label theme-visible-label-inline'}>
        Mode {theme === 'dark' ? 'sombre' : 'clair'}
      </span>
    </button>
  );
}

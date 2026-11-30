'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { PanneauAide, type Contacts } from './PanneauAide';

/**
 * BOUTON D’AIDE FLOTTANT — une icône casque, sans tête humaine.
 *
 * Il n’est jamais imposé au-dessus du contenu : la personne peut le faire
 * glisser sur un emplacement libre et cette position est retenue sur l’appareil.
 * Un clic ouvre ensuite les canaux réels (discussion en temps réel, WhatsApp,
 * appel, e-mail et report).
 */
export function SupportFab({
  whatsapp,
  telephone,
  courriel,
  discussionLibelle = 'Discussion en temps réel avec le support',
}: Contacts & { discussionLibelle?: string }) {
  const [ouvert, setOuvert] = useState(false);
  const bouton = useRef<HTMLButtonElement>(null);
  const glisse = useRef<{ sx: number; sy: number; ox: number; oy: number; bouge: boolean } | null>(null);
  const dernier = useRef<{ x: number; y: number } | null>(null);
  const empecherClic = useRef(false);

  useEffect(() => {
    function placer(x: number, y: number, memoriser: boolean) {
      const element = bouton.current;
      if (!element) return;
      const marge = 8;
      const taille = element.offsetWidth || 48;
      const px = Math.max(marge, Math.min(window.innerWidth - taille - marge, x));
      const py = Math.max(marge, Math.min(window.innerHeight - taille - marge, y));
      element.style.left = `${px}px`;
      element.style.top = `${py}px`;
      element.style.right = 'auto';
      element.style.bottom = 'auto';
      dernier.current = { x: px, y: py };
      if (memoriser) {
        try {
          localStorage.setItem('davar_support_pos', JSON.stringify({ x: Math.round(px), y: Math.round(py) }));
        } catch {
          /* Le déplacement reste effectif pour cette session. */
        }
      }
    }

    function restaurer() {
      try {
        const position = JSON.parse(localStorage.getItem('davar_support_pos') ?? 'null') as { x?: number; y?: number } | null;
        if (position?.x != null && position.y != null) {
          placer(position.x, position.y, false);
          return;
        }
      } catch {
        /* Position absente ou illisible : le CSS fournit la position initiale. */
      }
      const element = bouton.current;
      if (element) placer(window.innerWidth - element.offsetWidth - 22, window.innerHeight - element.offsetHeight - 112, false);
    }

    function bouger(event: PointerEvent) {
      const etat = glisse.current;
      if (!etat) return;
      const dx = event.clientX - etat.sx;
      const dy = event.clientY - etat.sy;
      if (!etat.bouge && Math.hypot(dx, dy) > 7) {
        etat.bouge = true;
        bouton.current?.classList.add('dragging');
      }
      if (etat.bouge) {
        if (event.cancelable) event.preventDefault();
        placer(etat.ox + dx, etat.oy + dy, false);
      }
    }

    function relacher() {
      const etat = glisse.current;
      if (!etat) return;
      bouton.current?.classList.remove('dragging');
      if (etat.bouge && dernier.current) {
        placer(dernier.current.x, dernier.current.y, true);
        empecherClic.current = true;
        window.setTimeout(() => { empecherClic.current = false; }, 100);
      }
      glisse.current = null;
    }

    document.addEventListener('pointermove', bouger, { passive: false });
    document.addEventListener('pointerup', relacher);
    document.addEventListener('pointercancel', relacher);
    window.addEventListener('resize', restaurer);
    restaurer();
    return () => {
      document.removeEventListener('pointermove', bouger);
      document.removeEventListener('pointerup', relacher);
      document.removeEventListener('pointercancel', relacher);
      window.removeEventListener('resize', restaurer);
    };
  }, []);

  function appuyer(event: React.PointerEvent<HTMLButtonElement>) {
    const element = bouton.current;
    if (!element) return;
    const rectangle = element.getBoundingClientRect();
    glisse.current = { sx: event.clientX, sy: event.clientY, ox: rectangle.left, oy: rectangle.top, bouge: false };
  }

  function cliquer(event: React.MouseEvent<HTMLButtonElement>) {
    if (empecherClic.current) {
      event.preventDefault();
      return;
    }
    setOuvert(true);
  }

  return (
    <>
      <button
        ref={bouton}
        className="fab-sup"
        title={`${discussionLibelle} · glissez pour déplacer · cliquez pour ouvrir l’aide`}
        aria-label={`${discussionLibelle} — glissez pour déplacer`}
        onPointerDown={appuyer}
        onClick={cliquer}
      >
        <Icon nom="headset" taille={20} />
      </button>

      {ouvert && (
        <PanneauAide
          contacts={{ whatsapp, telephone, courriel }}
          discussionLibelle={discussionLibelle}
          onFermer={() => setOuvert(false)}
        />
      )}
    </>
  );
}

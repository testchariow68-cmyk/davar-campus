'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { LogoutButton } from '../LogoutButton';

/**
 * MENU DU COMPTE — une seule identité visuelle, puis les deux destinations
 * utiles. La photo se change dans « Mon profil » : elle n'est pas dupliquée
 * dans cette petite carte, ce qui évite deux avatars et deux instructions
 * concurrentes.
 */
export function UserMenu({
  nom,
  email,
  variante = 'barre',
  couleur,
  photoUrl,
  // Conservé dans l'interface pour les coquilles existantes : le dépôt est
  // volontairement réalisé uniquement dans la page Mon profil.
  depotsPossibles: _depotsPossibles = false,
  profilHref = '/campus/profil',
  parametresHref = '/campus/parametres',
}: {
  nom: string;
  email: string;
  /** « avatar » : le bouton du bandeau, comme `cpUserMenu()` du prototype. */
  variante?: 'barre' | 'avatar';
  couleur?: string;
  photoUrl?: string | null;
  depotsPossibles?: boolean;
  profilHref?: string;
  parametresHref?: string;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [photo, setPhoto] = useState(photoUrl ?? null);
  const zone = useRef<HTMLDivElement>(null);

  useEffect(() => setPhoto(photoUrl ?? null), [photoUrl]);

  useEffect(() => {
    function surClic(event: MouseEvent) {
      if (!zone.current?.contains(event.target as Node)) setOuvert(false);
    }
    function surEchap(event: KeyboardEvent) {
      if (event.key === 'Escape') setOuvert(false);
    }
    document.addEventListener('mousedown', surClic);
    document.addEventListener('keydown', surEchap);
    return () => {
      document.removeEventListener('mousedown', surClic);
      document.removeEventListener('keydown', surEchap);
    };
  }, []);

  const initiale = nom
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((morceau) => morceau[0])
    .join('')
    .toUpperCase() || '?';

  return (
    <div className="dd-anchor" ref={zone}>
      <button
        className={variante === 'avatar' ? 'cp-ava-btn' : 'icon-btn'}
        style={variante === 'avatar' ? undefined : { padding: 2 }}
        onClick={() => setOuvert(!ouvert)}
        title="Mon compte — photo et profil"
        aria-label="Mon compte — photo et profil"
        aria-expanded={ouvert}
      >
        <span className="avatar" style={{ background: couleur ?? 'var(--violet)', overflow: 'hidden' }} aria-hidden="true">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" />
          ) : initiale}
        </span>
      </button>

      {ouvert && (
        <div className="dd-menu profile-menu">
          <div className="profile-menu-head">
            <div className="wrap">
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>{nom}</div>
              <div className="xs muted">{email}</div>
            </div>
          </div>

          <Link className="dd-item" href={profilHref} onClick={() => setOuvert(false)}>
            <Icon nom="user" taille={15} /> Mon profil
          </Link>
          <Link className="dd-item" href={parametresHref} onClick={() => setOuvert(false)}>
            <Icon nom="settings" taille={15} /> Paramètres
          </Link>
          <div className="dd-sep" />
          <LogoutButton className="dd-item" style={{ width: '100%', textAlign: 'left' }}>
            <Icon nom="logout" taille={15} /> Se déconnecter
          </LogoutButton>
        </div>
      )}
    </div>
  );
}

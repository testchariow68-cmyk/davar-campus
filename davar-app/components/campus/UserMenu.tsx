'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

/**
 * MENU DU COMPTE — le compte, la photo réellement affichée et les accès
 * directs vers sa gestion. Depuis ce menu, on peut voir la photo en grand et,
 * lorsque le stockage est relié, choisir/envoyer une nouvelle photo sans
 * quitter le campus. Le profil complet reste disponible pour les autres champs.
 */
export function UserMenu({
  nom,
  email,
  variante = 'barre',
  couleur,
  photoUrl,
  depotsPossibles = false,
}: {
  nom: string;
  email: string;
  /** « avatar » : le bouton du bandeau, comme `cpUserMenu()` du prototype. */
  variante?: 'barre' | 'avatar';
  couleur?: string;
  photoUrl?: string | null;
  depotsPossibles?: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [photo, setPhoto] = useState(photoUrl ?? null);
  const [photoOuverte, setPhotoOuverte] = useState(false);
  const [photoEtat, setPhotoEtat] = useState<'repos' | 'envoi'>('repos');
  const [photoMessage, setPhotoMessage] = useState<string | null>(null);
  const zone = useRef<HTMLDivElement>(null);
  const champPhoto = useRef<HTMLInputElement>(null);
  const objetPhoto = useRef<string | null>(null);

  useEffect(() => setPhoto(photoUrl ?? null), [photoUrl]);

  useEffect(() => {
    function surClic(event: MouseEvent) {
      if (!zone.current?.contains(event.target as Node)) setOuvert(false);
    }
    function surEchap(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setPhotoOuverte(false);
        setOuvert(false);
      }
    }
    document.addEventListener('mousedown', surClic);
    document.addEventListener('keydown', surEchap);
    return () => {
      document.removeEventListener('mousedown', surClic);
      document.removeEventListener('keydown', surEchap);
    };
  }, []);

  useEffect(() => () => {
    if (objetPhoto.current) URL.revokeObjectURL(objetPhoto.current);
  }, []);

  const initiale = nom
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((morceau) => morceau[0])
    .join('')
    .toUpperCase() || '?';

  async function choisirPhoto(fichier: File | undefined) {
    if (!fichier) return;
    if (!fichier.type.startsWith('image/')) {
      setPhotoMessage('Choisissez une image JPG, PNG ou WebP.');
      return;
    }
    if (fichier.size > 10 * 1024 * 1024) {
      setPhotoMessage('La photo doit peser moins de 10 Mo.');
      return;
    }
    setPhotoEtat('envoi');
    setPhotoMessage(null);
    try {
      const extension = (fichier.name.split('.').pop() ?? 'jpg').toLowerCase();
      const preparation = await fetch('/api/campus/profil', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'photo_depot', extension, octets: fichier.size }),
      });
      const signature = (await preparation.json().catch(() => ({}))) as {
        ok?: boolean;
        url?: string;
        cle?: string;
        message?: string;
      };
      if (!preparation.ok || !signature.ok || !signature.url || !signature.cle) {
        setPhotoMessage(signature.message ?? 'La photo ne peut pas être envoyée pour le moment.');
        return;
      }
      const depot = await fetch(signature.url, {
        method: 'PUT',
        body: fichier,
        headers: { 'content-type': fichier.type },
      });
      if (!depot.ok) {
        setPhotoMessage('L’envoi de la photo a échoué. Réessayez dans un instant.');
        return;
      }
      const confirmation = await fetch('/api/campus/profil', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'photo', cle: signature.cle }),
      });
      const resultat = (await confirmation.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!confirmation.ok || !resultat.ok) {
        setPhotoMessage(resultat.message ?? 'La photo n’a pas pu être enregistrée.');
        return;
      }
      if (objetPhoto.current) URL.revokeObjectURL(objetPhoto.current);
      objetPhoto.current = URL.createObjectURL(fichier);
      setPhoto(objetPhoto.current);
      setPhotoMessage('Photo enregistrée. Elle est maintenant visible dans votre campus.');
    } catch {
      setPhotoMessage('Le réseau n’a pas répondu. Réessayez dans un instant.');
    } finally {
      setPhotoEtat('repos');
      if (champPhoto.current) champPhoto.current.value = '';
    }
  }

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
            <span className="profile-menu-avatar avatar lg" style={{ background: couleur ?? 'var(--violet)', overflow: 'hidden' }} aria-hidden="true">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt="" />
              ) : initiale}
            </span>
            <div className="wrap">
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>{nom}</div>
              <div className="xs muted">{email}</div>
            </div>
          </div>

          <div className="profile-menu-photo">
            <div className="row" style={{ alignItems: 'flex-start', gap: 9 }}>
              <span className="profile-menu-photo-thumb" aria-hidden="true">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="" />
                ) : initiale}
              </span>
              <div className="wrap">
                <b>Photo de profil</b>
                <small>{photo ? 'Photo actuellement affichée' : 'Vos initiales sont affichées'}</small>
              </div>
            </div>
            <div className="profile-menu-photo-actions">
              {photo && (
                <button className="btn btn-sm" type="button" onClick={() => setPhotoOuverte(true)}>
                  <Icon nom="eye" taille={13} /> Voir la photo
                </button>
              )}
              {depotsPossibles && (
                <button className="btn btn-sm btn-primary" type="button" disabled={photoEtat === 'envoi'} onClick={() => champPhoto.current?.click()}>
                  <Icon nom="camera" taille={13} /> {photoEtat === 'envoi' ? 'Envoi…' : 'Choisir une photo'}
                </button>
              )}
            </div>
            {photoMessage && <span className="xs profile-menu-photo-message" role="status" aria-live="polite">{photoMessage}</span>}
            <input
              ref={champPhoto}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={(event) => void choisirPhoto(event.target.files?.[0])}
            />
            <a className="profile-menu-photo-link" href="/campus/profil#photo">
              Voir et modifier la photo dans Mon profil <Icon nom="arrowR" taille={12} />
            </a>
          </div>

          <a className="dd-item" href="/campus/profil">
            <Icon nom="user" taille={15} /> Mon profil
          </a>
          <a className="dd-item" href="/campus/parametres">
            <Icon nom="settings" taille={15} /> Paramètres
          </a>
          <div className="dd-sep" />
          <form action="/api/auth/logout" method="post">
            <button className="dd-item" type="submit" style={{ width: '100%', textAlign: 'left' }}>
              <Icon nom="logout" taille={15} /> Se déconnecter
            </button>
          </form>
        </div>
      )}

      {photoOuverte && photo && (
        <div className="photo-lightbox" role="dialog" aria-modal="true" aria-label="Photo de profil" onClick={(event) => event.target === event.currentTarget && setPhotoOuverte(false)}>
          <div className="photo-lightbox-card">
            <button className="icon-btn photo-lightbox-close" type="button" onClick={() => setPhotoOuverte(false)} aria-label="Fermer la photo">
              <Icon nom="x" taille={18} />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo} alt={`Photo de profil de ${nom}`} />
            <b>{nom}</b>
          </div>
        </div>
      )}
    </div>
  );
}

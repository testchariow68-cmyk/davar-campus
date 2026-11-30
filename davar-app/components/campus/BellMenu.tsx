'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export type NotificationAffichee = {
  id: string;
  kind: string;
  titre: string;
  corps: string | null;
  route: string | null;
  atMs: number;
  lue: boolean;
};

function ilYA(atMs: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - atMs) / 60000));
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const heures = Math.round(minutes / 60);
  if (heures < 24) return `il y a ${heures} h`;
  return `il y a ${Math.round(heures / 24)} j`;
}

/**
 * CLOCHE — une notification lue perd immédiatement son libellé « New ».
 * Le point de la cloche reste tant qu'au moins une autre notification est
 * encore non lue ; il disparaît seulement quand le compte serveur arrive à 0.
 * Les notifications lues restent ensuite visibles jusqu'à leur expiration.
 */
// Le menu peut contenir l'historique récent ; CSS n'en montre que trois à la fois.
// Le défilement reste celui du navigateur, sans barre de progression ajoutée.
const LIMITE_CLOCHE = 20;

export function BellMenu({ initiales, nonLuesInitiales }: { initiales: NotificationAffichee[]; nonLuesInitiales: number }) {
  const [ouvert, setOuvert] = useState(false);
  const [liste, setListe] = useState(initiales.slice(0, LIMITE_CLOCHE));
  const [nonLues, setNonLues] = useState(nonLuesInitiales);
  const zone = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function surClic(evenement: MouseEvent) {
      if (ouvert && zone.current && !zone.current.contains(evenement.target as Node)) setOuvert(false);
    }
    document.addEventListener('mousedown', surClic);
    return () => document.removeEventListener('mousedown', surClic);
  }, [ouvert]);

  async function agir(action: 'lire' | 'tout_lire', id?: string) {
    const listeAvant = liste;
    const nonLuesAvant = nonLues;
    // Optimiste : « New » et le point doivent disparaître au même instant que
    // le clic. La réponse serveur reste l’autorité et corrige l’état si besoin.
    if (action === 'lire' && id) {
      setListe((actuelle) => actuelle.map((notification) => (notification.id === id ? { ...notification, lue: true } : notification)));
      setNonLues((actuel) => Math.max(0, actuel - 1));
    } else if (action === 'tout_lire') {
      setListe((actuelle) => actuelle.map((notification) => ({ ...notification, lue: true })));
      setNonLues(0);
    }
    try {
      const reponse = await fetch('/api/campus/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, id, surface: 'bell' }),
      });
      const donnees = (await reponse.json().catch(() => ({}))) as { nonLues?: number; notifications?: NotificationAffichee[] };
      if (typeof donnees.nonLues === 'number') setNonLues(donnees.nonLues);
      if (Array.isArray(donnees.notifications)) setListe(donnees.notifications.slice(0, LIMITE_CLOCHE));
      else if (!reponse.ok) throw new Error('notification refusée');
    } catch {
      setListe(listeAvant);
      setNonLues(nonLuesAvant);
      /* le clic suivant retentera */
    }
  }

  return (
    <div className="dd-anchor" ref={zone}>
      <button className="icon-btn" aria-label="Notifications" onClick={() => setOuvert((etat) => !etat)}>
        <Icon nom="bell" taille={18} />
        {nonLues > 0 && <span className="n-badge" aria-label={`${nonLues} notification${nonLues > 1 ? 's' : ''} non lue${nonLues > 1 ? 's' : ''}`} />}
      </button>

      {ouvert && (
        <div className="dd-menu notif-dd">
          <div className="row between notif-dd-head">
            <b style={{ fontSize: 13 }}>Notifications</b>
            {nonLues > 0 && (
              <button className="btn btn-ghost btn-sm" onClick={() => void agir('tout_lire')}>
                Tout marquer lu
              </button>
            )}
          </div>
          <div className="notif-scroll" aria-label="Liste des notifications">
            {liste.length === 0 && <div className="xs muted" style={{ padding: 14 }}>Aucune notification pour l’instant.</div>}
            {liste.map((notification) => (
              <div
                key={notification.id}
                className="dd-item"
                style={{ alignItems: 'flex-start', opacity: notification.lue ? 0.62 : 1 }}
                onClick={() => {
                  if (!notification.lue) void agir('lire', notification.id);
                }}
                onKeyDown={(event) => {
                  if ((event.key === 'Enter' || event.key === ' ') && !notification.lue) {
                    event.preventDefault();
                    void agir('lire', notification.id);
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <Icon nom={notification.kind === 'coach' ? 'message' : notification.kind === 'ai' ? 'sparkles' : 'bell'} taille={15} />
                <span className="wrap">
                  <span className="notif-title-line">
                    <b>{notification.titre}</b>
                    {!notification.lue && <span className="notification-new-signal">New</span>}
                  </span>
                  {notification.corps && <div className="xs muted">{notification.corps}</div>}
                  <div className="xs faint">{ilYA(notification.atMs)}</div>
                </span>
              </div>
            ))}
          </div>
          <div className="xs faint notif-dd-foot">
            Une notification lue disparaît après 48 heures.
          </div>
        </div>
      )}
    </div>
  );
}

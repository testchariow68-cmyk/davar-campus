'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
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

/**
 * LES DEUX GROUPES DU PROTOTYPE (`vNotifs`) : « Formation (prioritaire) »
 * puis « Campus ». Ils sont présentés ici en une seule liste verticale, plus
 * calme et plus proche des interfaces de messagerie : une ligne par notification,
 * avec seulement les espacements et séparateurs nécessaires.
 */
const FORMATION = ['coach', 'devoir'];

function jour(atMs: number): string {
  return new Date(atMs).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * NOTIFICATIONS — `vNotifs()` du prototype : « Vos formations d'abord, la vie
 * du campus ensuite ». Les groupes restent distincts dans une liste verticale,
 * avec un bouton « Tout marquer comme lu » et une ligne qui confirme la lecture.
 */
export function NotificationsEcran({ initiales }: { initiales: NotificationAffichee[] }) {
  const router = useRouter();
  const [liste, setListe] = useState(initiales);

  async function poster(action: string, id?: string) {
    const listeAvant = liste;
    // Le retour visuel ne dépend pas du délai réseau : New disparaît dès le
    // clic, puis la liste renvoyée par le serveur confirme l’écriture.
    if (action === 'lire' && id) {
      setListe((actuelle) => actuelle.map((notification) => (notification.id === id ? { ...notification, lue: true } : notification)));
    } else if (action === 'tout_lire') {
      setListe((actuelle) => actuelle.map((notification) => ({ ...notification, lue: true })));
    }
    try {
      const reponse = await fetch('/api/campus/notifications', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, id, surface: 'page' }),
      });
      const donnees = (await reponse.json().catch(() => ({}))) as { notifications?: NotificationAffichee[] };
      if (Array.isArray(donnees.notifications)) setListe(donnees.notifications);
      else if (!reponse.ok) throw new Error('notification refusée');
      router.refresh();
    } catch {
      setListe(listeAvant);
    }
  }

  function ouvrir(notification: NotificationAffichee) {
    // Une notification est un signal, pas un lien : le clic confirme seulement
    // qu’elle a été lue. La personne reste sur l’écran qu’elle consulte.
    if (!notification.lue) void poster('lire', notification.id);
  }

  const formations = liste.filter((notification) => FORMATION.includes(notification.kind));
  const campus = liste.filter((notification) => !FORMATION.includes(notification.kind));

  if (liste.length === 0) {
    return (
      <div className="empty">
        <Icon nom="bell" taille={30} />
        <div className="mt8" style={{ fontWeight: 700, color: 'var(--muted)' }}>
          Rien à signaler pour l’instant
        </div>
        <div className="xs mt4">Les activités de vos formations et du campus apparaîtront ici.</div>
      </div>
    );
  }

  const colonne = (titre: string, lignes: NotificationAffichee[]) => (
    <section className="notification-group" aria-labelledby={`notification-group-${titre.startsWith('Formation') ? 'formation' : 'campus'}`}>
      <div className="notification-group-head">
        <span className="eyebrow" id={`notification-group-${titre.startsWith('Formation') ? 'formation' : 'campus'}`}>
          {titre}
        </span>
      </div>
      {lignes.length === 0 ? (
        <div className="xs muted notification-group-empty">
          {titre.startsWith('Formation')
            ? 'Aucune notification de formation.'
            : 'Aucune notification du campus.'}
        </div>
      ) : (
        <div className="notification-list">
          {lignes.map((notification) => (
            <div
              key={notification.id}
              className={`nt-line ${notification.lue ? '' : 'unread'}`}
              onClick={() => ouvrir(notification)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  ouvrir(notification);
                }
              }}
              role="button"
              tabIndex={0}
              title="Marquer comme lu"
            >
              <div className="row between" style={{ gap: 8 }}>
                <b>{notification.titre}</b>
              </div>
              {notification.corps && <span className="xs muted">{notification.corps}</span>}
              <span className="xs faint">{jour(notification.atMs)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Notifications</h1>
          <p>Vos formations d’abord, la vie du campus ensuite.</p>
        </div>
        <button className="btn btn-sm" onClick={() => poster('tout_lire')}>
          <Icon nom="check" taille={14} /> Tout marquer comme lu
        </button>
      </div>

      <div className="notifications-flow">
        {colonne('Formation (prioritaire)', formations)}
        {colonne('Campus', campus)}
      </div>
    </>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { Icon } from './Icon';

type SessionItem = {
  id: string;
  createdAtMs: number;
  lastSeenAtMs: number;
  name: string;
  current: boolean;
};

function dateLisible(timestamp: number): string {
  if (!timestamp) return 'date non disponible';
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(timestamp));
}

/**
 * Les sessions sont gérées séparément de la passkey. Un nom de navigateur
 * aide à retrouver un profil, mais ne promet jamais de reconnaître le matériel.
 */
export function GestionSessions() {
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [chargement, setChargement] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [revoque, setRevoque] = useState<string | null>(null);

  async function charger() {
    setChargement(true);
    try {
      const response = await fetch('/api/auth/sessions', { cache: 'no-store' });
      const payload = (await response.json().catch(() => ({}))) as { sessions?: SessionItem[] };
      if (!response.ok) {
        setMessage('Les sessions actives ne sont pas disponibles pour le moment.');
        return;
      }
      setSessions(Array.isArray(payload.sessions) ? payload.sessions : []);
      setMessage(null);
    } catch {
      setMessage('Les sessions actives ne sont pas disponibles pour le moment.');
    } finally {
      setChargement(false);
    }
  }

  useEffect(() => {
    void charger();
  }, []);

  async function revoquer(id: string) {
    setRevoque(id);
    try {
      const response = await fetch('/api/auth/sessions', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: id }),
      });
      if (!response.ok) {
        setMessage('Cette session n’a pas pu être révoquée.');
        return;
      }
      setSessions((anciennes) => anciennes.filter((session) => session.id !== id));
      setMessage('Session révoquée.');
    } catch {
      setMessage('Cette session n’a pas pu être révoquée.');
    } finally {
      setRevoque(null);
    }
  }

  return (
    <section className="card card-pad session-management" aria-labelledby="sessions-titre">
      <div className="eyebrow mb8">Sessions</div>
      <h2 id="sessions-titre" className="h3">Navigateurs et profils connectés</h2>
      <p className="xs muted mt8">
        Le nom indique un navigateur et un système détectables. Il décrit un profil ou une PWA, pas un appareil physique certain.
      </p>
      {chargement ? (
        <p className="xs muted mt16">Chargement des sessions…</p>
      ) : sessions.length === 0 ? (
        <p className="xs muted mt16">Aucune session active à afficher.</p>
      ) : (
        <div className="session-list mt16">
          {sessions.map((session) => (
            <div className="session-item" key={session.id}>
              <div className="session-item-icon" aria-hidden="true"><Icon nom="globe" taille={16} /></div>
              <div className="wrap">
                <div className="row session-item-title">
                  <b>{session.name}</b>
                  {session.current && <span className="badge b-green">Session actuelle</span>}
                </div>
                <div className="xs faint">Dernière activité : {dateLisible(session.lastSeenAtMs)}</div>
              </div>
              {!session.current && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => void revoquer(session.id)}
                  disabled={revoque === session.id}
                >
                  {revoque === session.id ? 'Révocation…' : 'Révoquer'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {message && <p className="xs muted mt12" role="status" aria-live="polite">{message}</p>}
      <p className="xs faint mt12">
        Un autre navigateur, profil, cookie supprimé ou installation PWA peut créer un contexte distinct. Une désinstallation ne révoque pas une session serveur déjà créée.
      </p>
    </section>
  );
}

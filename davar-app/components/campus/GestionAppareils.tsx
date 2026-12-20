'use client';

import { useEffect, useState } from 'react';
import { Icon } from './Icon';

type AppareilActif = {
  id: string;
  current: boolean;
  sessionCount: number;
  firstSeenAtMs: number;
  lastSeenAtMs: number;
  expiresAtMs: number;
};

function dateCourte(valeur: number): string {
  if (!valeur) return 'date inconnue';
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(valeur));
}

/**
 * Le compte peut libérer explicitement un ancien appareil. Le serveur compare
 * l'identifiant opaque reçu à l'empreinte des sessions et refuse toute
 * tentative de révoquer l'appareil courant depuis lui-même.
 */
export function GestionAppareils() {
  const [appareils, setAppareils] = useState<AppareilActif[]>([]);
  const [chargement, setChargement] = useState(true);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function charger() {
    setChargement(true);
    try {
      const reponse = await fetch('/api/auth/appareils', { cache: 'no-store' });
      const donnees = (await reponse.json().catch(() => ({}))) as { appareils?: AppareilActif[] };
      if (!reponse.ok || !Array.isArray(donnees.appareils)) throw new Error('lecture refusée');
      setAppareils(donnees.appareils);
      setMessage(null);
    } catch {
      setMessage('La liste des appareils n’est pas disponible pour le moment.');
    } finally {
      setChargement(false);
    }
  }

  useEffect(() => {
    void charger();
  }, []);

  async function deconnecter(appareil: AppareilActif) {
    if (appareil.current || enCours) return;
    if (!window.confirm('Déconnecter toutes les sessions de cet ancien appareil ?')) return;
    setEnCours(appareil.id);
    setMessage(null);
    try {
      const reponse = await fetch('/api/auth/appareils', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'revoquer', deviceId: appareil.id }),
      });
      const donnees = (await reponse.json().catch(() => ({}))) as { error?: string };
      if (!reponse.ok) {
        setMessage(
          donnees.error === 'device_not_found'
            ? 'Cet appareil n’a déjà plus de session active.'
            : 'La déconnexion de cet appareil a échoué. Réessayez.'
        );
        return;
      }
      await charger();
      setMessage('Ancien appareil déconnecté. Vous pouvez maintenant vous connecter depuis un autre appareil.');
    } catch {
      setMessage('La déconnexion de cet appareil a échoué. Réessayez.');
    } finally {
      setEnCours(null);
    }
  }

  return (
    <div className="mt16" aria-labelledby="appareils-actifs-title">
      <div className="eyebrow mb8" id="appareils-actifs-title">Appareils connectés</div>
      <p className="xs faint mt0">
        Deux appareils actifs au maximum. Les onglets et nouvelles connexions du même appareil ne comptent qu’une fois.
      </p>
      {chargement ? (
        <p className="xs faint mt8" role="status">Lecture des appareils…</p>
      ) : appareils.length === 0 ? (
        <p className="xs faint mt8">Aucune session active trouvée.</p>
      ) : (
        <div className="mt8" style={{ display: 'grid', gap: 8 }}>
          {appareils.map((appareil) => (
            <div className="row between" key={appareil.id} style={{ alignItems: 'flex-start', gap: 12 }}>
              <div>
                <div className="small">
                  <Icon nom={appareil.current ? 'check' : 'globe'} taille={14} />{' '}
                  <b>{appareil.current ? 'Cet appareil' : 'Autre appareil'}</b>
                </div>
                <div className="xs faint mt4">
                  Actif depuis le {dateCourte(appareil.firstSeenAtMs)} · dernière activité le {dateCourte(appareil.lastSeenAtMs)}
                </div>
                {appareil.sessionCount > 1 && (
                  <div className="xs faint mt4">{appareil.sessionCount} sessions sur cette identité d’appareil</div>
                )}
              </div>
              {!appareil.current && (
                <button
                  className="btn btn-ghost btn-sm"
                  type="button"
                  onClick={() => void deconnecter(appareil)}
                  disabled={enCours !== null}
                >
                  {enCours === appareil.id ? 'Déconnexion…' : 'Déconnecter'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {message && <p className="xs faint mt8" role="status" aria-live="polite">{message}</p>}
    </div>
  );
}

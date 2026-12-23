'use client';

import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Icon } from './Icon';

type AppareilItem = {
  id: string;
  createdAtMs: number;
  lastSeenAtMs: number;
  name: string;
  browser?: string;
  operatingSystem?: string;
  current: boolean;
};

type InventairePayload = {
  devices?: AppareilItem[];
  sessions?: AppareilItem[];
  deviceCount?: number;
  maxDevices?: number;
  canGeneratePairing?: boolean;
};

function dateLisible(timestamp: number): string {
  if (!timestamp) return 'date non disponible';
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(timestamp));
}

/**
 * L’interface parle d’appareils. Le serveur conserve encore le terme
 * « session » pour le contexte technique, mais le navigateur et le système
 * affichés servent seulement à reconnaître une connexion, pas à prouver un
 * matériel physique.
 */
export function GestionSessions() {
  const [appareils, setAppareils] = useState<AppareilItem[]>([]);
  const [peutAjouter, setPeutAjouter] = useState(false);
  const [chargement, setChargement] = useState(true);
  const [generation, setGeneration] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [deconnexion, setDeconnexion] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [qrExpireLe, setQrExpireLe] = useState<number | null>(null);

  async function charger(silencieux = false) {
    if (!silencieux) setChargement(true);
    try {
      const response = await fetch('/api/auth/sessions', { cache: 'no-store' });
      const payload = (await response.json().catch(() => ({}))) as InventairePayload;
      if (!response.ok) {
        setMessage('Vos appareils ne sont pas disponibles pour le moment.');
        return;
      }
      const liste = Array.isArray(payload.devices)
        ? payload.devices
        : Array.isArray(payload.sessions)
          ? payload.sessions
          : [];
      const count = Number(payload.deviceCount ?? liste.length);
      setAppareils(liste);
      setPeutAjouter(payload.canGeneratePairing ?? count < 2);
      // Dès que le nouvel appareil termine l'échange, le QR disparaît aussi de
      // l'écran qui l'a généré. Cela respecte la règle : aucun QR affiché à 2.
      if (count >= 2) {
        setQrUrl(null);
        setQrExpireLe(null);
      }
      setMessage(null);
    } catch {
      setMessage('Vos appareils ne sont pas disponibles pour le moment.');
    } finally {
      if (!silencieux) setChargement(false);
    }
  }

  useEffect(() => {
    void charger();
  }, []);

  useEffect(() => {
    if (!qrUrl || !qrExpireLe) return undefined;
    const remaining = Math.max(0, qrExpireLe - Date.now());
    const timer = window.setTimeout(() => {
      setQrUrl(null);
      setQrExpireLe(null);
      setMessage('Le QR a expiré. Générez-en un nouveau si nécessaire.');
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [qrUrl, qrExpireLe]);

  useEffect(() => {
    if (!qrUrl) return undefined;
    const timer = window.setInterval(() => void charger(true), 2000);
    return () => window.clearInterval(timer);
  }, [qrUrl]);

  async function genererQr() {
    if (!peutAjouter || generation) return;
    setGeneration(true);
    try {
      const response = await fetch('/api/auth/appairage', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'generer' }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        pairingUrl?: string;
        expiresAtMs?: number;
        error?: string;
      };
      if (!response.ok || typeof payload.pairingUrl !== 'string') {
        setPeutAjouter(false);
        setMessage(
          payload.error === 'device_limit_reached'
            ? 'Deux appareils sont déjà enregistrés. Déconnectez l’autre appareil avant d’en ajouter un nouveau.'
            : 'Le QR ne peut pas être généré pour le moment.'
        );
        return;
      }
      setQrUrl(payload.pairingUrl);
      setQrExpireLe(typeof payload.expiresAtMs === 'number' ? payload.expiresAtMs : Date.now() + 5 * 60 * 1000);
      setMessage(null);
    } catch {
      setMessage('Le QR ne peut pas être généré pour le moment.');
    } finally {
      setGeneration(false);
    }
  }

  async function deconnecterAutreAppareil(id: string) {
    setDeconnexion(id);
    try {
      const response = await fetch('/api/auth/sessions', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: id }),
      });
      if (!response.ok) {
        setMessage('L’autre appareil n’a pas pu être déconnecté.');
        return;
      }
      setAppareils((anciens) => anciens.filter((appareil) => appareil.id !== id));
      setPeutAjouter(true);
      setMessage('L’autre appareil a été déconnecté. Vous pouvez en ajouter un nouveau.');
    } catch {
      setMessage('L’autre appareil n’a pas pu être déconnecté.');
    } finally {
      setDeconnexion(null);
    }
  }

  return (
    <section className="card card-pad session-management" aria-labelledby="appareils-titre">
      <div className="eyebrow mb8">Appareils</div>
      <h2 id="appareils-titre" className="h3">Vos appareils connectés</h2>
      <p className="xs muted mt8">
        Vous pouvez utiliser DAVAR sur deux appareils au maximum. Le navigateur et le système indiqués vous aident à reconnaître chaque connexion.
      </p>
      {chargement ? (
        <p className="xs muted mt16">Chargement de vos appareils…</p>
      ) : appareils.length === 0 ? (
        <p className="xs muted mt16">Aucun appareil connecté à afficher.</p>
      ) : (
        <div className="session-list mt16">
          {appareils.map((appareil) => (
            <div className="session-item" key={appareil.id}>
              <div className="session-item-icon" aria-hidden="true"><Icon nom="globe" taille={16} /></div>
              <div className="wrap">
                <div className="row session-item-title">
                  <b>{appareil.name}</b>
                  {appareil.current && <span className="badge b-green">Appareil actuel</span>}
                </div>
                {(appareil.browser || appareil.operatingSystem) && (
                  <div className="xs faint">{[appareil.browser, appareil.operatingSystem].filter(Boolean).join(' · ')}</div>
                )}
                <div className="xs faint">
                  Ajouté le {dateLisible(appareil.createdAtMs)} · Dernière activité : {dateLisible(appareil.lastSeenAtMs)}
                </div>
              </div>
              {!appareil.current && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => void deconnecterAutreAppareil(appareil.id)}
                  disabled={deconnexion === appareil.id}
                >
                  {deconnexion === appareil.id ? 'Déconnexion…' : 'Déconnecter'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {peutAjouter && (
        <div className="mt16">
          <button type="button" className="btn btn-sm btn-primary" onClick={() => void genererQr()} disabled={generation}>
            {generation ? 'Préparation du QR…' : 'Ajouter un appareil'}
          </button>
          <p className="xs faint mt8">Générez un QR sur cet appareil, puis scannez-le avec le nouvel appareil.</p>
        </div>
      )}

      {!peutAjouter && appareils.length >= 2 && !qrUrl && (
        <p className="xs faint mt12">Les deux emplacements sont utilisés. Déconnectez l’autre appareil pour en ajouter un nouveau.</p>
      )}

      {qrUrl && qrExpireLe && (
        <div className="card card-pad mt16" aria-label="QR d’ajout d’un appareil">
          <b>Scannez ce QR avec le nouvel appareil</b>
          <p className="xs muted mt8">Le code expire le {dateLisible(qrExpireLe)} et ne peut servir qu’une seule fois.</p>
          <div className="mt12" style={{ background: '#fff', display: 'inline-block', padding: 12, borderRadius: 8 }}>
            <QRCodeSVG value={qrUrl} size={220} includeMargin aria-label="Code QR pour ajouter un appareil" />
          </div>
        </div>
      )}

      {message && <p className="xs muted mt12" role="status" aria-live="polite">{message}</p>}
      <p className="xs faint mt12">
        Un autre appareil se reconnaît par son navigateur et son système affichés ici. Si vous ne le reconnaissez pas, déconnectez-le.
      </p>
    </section>
  );
}

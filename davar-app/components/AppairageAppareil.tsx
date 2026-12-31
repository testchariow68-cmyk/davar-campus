'use client';

import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { routeApresConnexion } from '@/lib/role-route';

type PairingMode = 'nouvel-appareil' | 'autoriser' | 'ordinateur';
type PairingState = 'pret' | 'en-cours' | 'attente' | 'ok' | 'expire' | 'erreur';

type PairingResponse = {
  ok?: boolean;
  pairingUrl?: string;
  expiresAtMs?: number;
  status?: 'waiting' | 'authorized' | 'consumed' | 'expired';
  error?: string;
  role?: 'student' | 'staff' | 'admin';
};

function codeDepuisUrl(value: string): string | null {
  try {
    return new URL(value, window.location.origin).searchParams.get('code');
  } catch {
    return null;
  }
}

const MESSAGE_QR =
  'Pour ajouter cet appareil, utilisez votre premier appareil déjà connecté pour scanner son QR code. Si vous n’y avez plus accès, utilisez “Mot de passe oublié” : cela réinitialisera les connexions.';

function messageErreur(code: string | undefined): string {
  if (code === 'device_limit_reached')
    return 'Deux appareils sont déjà enregistrés. Révoquez l’accès de l’autre appareil depuis Paramètres > Appareils.';
  if (code === 'unauthorized' || code === 'pairing_invalid') return MESSAGE_QR;
  return 'Ce QR n’est plus valide. Demandez un nouveau code depuis l’appareil déjà connecté.';
}

/**
 * Trois situations partagent la même page :
 *  - un nouvel appareil consomme le QR affiché par le premier ;
 *  - le premier appareil connecté autorise le QR affiché par le nouvel appareil ;
 *  - l’appareil sans caméra demande et affiche lui-même un QR, puis attend
 *    l’accord du premier appareil déjà connecté. Dans tous les cas, le serveur
 *    reste l’autorité : le navigateur
 *    ne reçoit jamais un mot de passe et la limite de deux appareils demeure.
 */
export function AppairageAppareil({ code, mode }: { code: string; mode: PairingMode }) {
  const [etat, setEtat] = useState<PairingState>(
    mode === 'ordinateur' ? 'en-cours' : code ? 'pret' : 'erreur'
  );
  const [message, setMessage] = useState<string | null>(
    mode === 'ordinateur'
      ? 'Préparation d’un QR temporaire…'
      : code
        ? null
        : 'Ce lien ne contient pas de code d’ajout.'
  );
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(null);
  const [codeOrdinateur, setCodeOrdinateur] = useState<string | null>(null);
  const demandeLancee = useRef(false);
  const fluxActif = useRef(true);
  const consommationLancee = useRef(false);

  async function consommer(codeAUtiliser: string) {
    if (!codeAUtiliser || consommationLancee.current) return;
    consommationLancee.current = true;
    setEtat('en-cours');
    setMessage(null);
    try {
      const response = await fetch('/api/auth/appairage', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'utiliser', code: codeAUtiliser }),
      });
      const payload = (await response.json().catch(() => ({}))) as PairingResponse;
      if (!response.ok) {
        consommationLancee.current = false;
        setEtat(response.status === 409 && payload.error === 'device_limit_reached' ? 'erreur' : 'expire');
        setMessage(messageErreur(payload.error));
        return;
      }
      const destination = routeApresConnexion(payload.role);
      if (destination === '/connexion') {
        consommationLancee.current = false;
        setEtat('erreur');
        setMessage('Le rôle de ce compte ne permet pas de choisir un espace automatiquement.');
        return;
      }
      setEtat('ok');
      setMessage(destination === '/campus' ? 'Cet appareil est maintenant connecté à votre campus.' : 'Cet appareil est maintenant connecté à la direction.');
      window.setTimeout(() => window.location.assign(destination), 300);
    } catch {
      consommationLancee.current = false;
      setEtat('erreur');
      setMessage('La connexion de cet appareil est momentanément indisponible. Réessayez.');
    }
  }

  async function ajouterCetAppareil() {
    if (mode !== 'nouvel-appareil' || !code || etat === 'en-cours') return;
    await consommer(code);
  }

  async function autoriserOrdinateur() {
    if (mode !== 'autoriser' || !code || etat === 'en-cours' || etat === 'ok') return;
    setEtat('en-cours');
    setMessage(null);
    try {
      const response = await fetch('/api/auth/appairage', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'autoriser', code }),
      });
      const payload = (await response.json().catch(() => ({}))) as PairingResponse;
      if (!response.ok) {
        setEtat(payload.error === 'device_limit_reached' ? 'erreur' : 'expire');
        setMessage(messageErreur(payload.error));
        return;
      }
      setEtat('ok');
      setMessage('Cet ordinateur est autorisé. Il va terminer sa connexion automatiquement.');
    } catch {
      setEtat('erreur');
      setMessage('L’autorisation de cet appareil est momentanément indisponible. Réessayez.');
    }
  }

  async function demanderQr(force = false) {
    if (demandeLancee.current && !force) return;
    demandeLancee.current = true;
    fluxActif.current = true;
    consommationLancee.current = false;
    setEtat('en-cours');
    setMessage('Préparation d’un QR temporaire…');
    setQrUrl(null);
    setCodeOrdinateur(null);
    setExpiresAtMs(null);
    try {
      const response = await fetch('/api/auth/appairage', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'demander' }),
      });
      const payload = (await response.json().catch(() => ({}))) as PairingResponse;
      const codeDemande = typeof payload.pairingUrl === 'string' ? codeDepuisUrl(payload.pairingUrl) : null;
      if (!response.ok || !payload.pairingUrl || !codeDemande) {
        setEtat('erreur');
        setMessage(messageErreur(payload.error));
        demandeLancee.current = false;
        return;
      }
      setQrUrl(payload.pairingUrl);
      setCodeOrdinateur(codeDemande);
      setExpiresAtMs(typeof payload.expiresAtMs === 'number' ? payload.expiresAtMs : null);
      setEtat('attente');
      setMessage('Scannez ce QR avec votre téléphone déjà connecté au campus, puis confirmez l’autorisation.');
    } catch {
      setEtat('erreur');
      setMessage('Le QR ne peut pas être préparé pour le moment. Réessayez.');
      demandeLancee.current = false;
    }
  }

  useEffect(() => {
    if (mode !== 'ordinateur' || demandeLancee.current) return undefined;
    void demanderQr();
    return undefined;
    // La demande doit être lancée une seule fois pour cette page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (mode !== 'ordinateur' || !codeOrdinateur || !fluxActif.current) return undefined;
    const pairingCode = codeOrdinateur;
    let vivant = true;
    async function verifierAutorisation() {
      try {
        const response = await fetch(
          `/api/auth/appairage?mode=ordinateur&code=${encodeURIComponent(pairingCode)}`,
          { cache: 'no-store' }
        );
        const payload = (await response.json().catch(() => ({}))) as PairingResponse;
        if (!vivant || !fluxActif.current) return;
        if (payload.status === 'authorized') {
          fluxActif.current = false;
          setMessage('Autorisation reçue. Connexion de cet appareil…');
          await consommer(pairingCode);
        } else if (payload.status === 'consumed') {
          fluxActif.current = false;
          setEtat('erreur');
          setMessage('Ce QR a déjà été utilisé. Demandez un nouveau code si nécessaire.');
        } else if (payload.status === 'expired') {
          fluxActif.current = false;
          setEtat('expire');
          setMessage('Ce QR a expiré. Affichez-en un nouveau.');
        }
      } catch {
        // Une lecture de statut manquée ne ferme pas le QR : le prochain tour
        // reprend sans interrompre l’autorisation sur le téléphone.
      }
    }
    void verifierAutorisation();
    const timer = window.setInterval(() => void verifierAutorisation(), 1500);
    return () => {
      vivant = false;
      window.clearInterval(timer);
    };
  }, [codeOrdinateur]);

  useEffect(() => {
    if (mode !== 'ordinateur' || !expiresAtMs || etat === 'ok') return undefined;
    const remaining = Math.max(0, expiresAtMs - Date.now());
    const timer = window.setTimeout(() => {
      fluxActif.current = false;
      setEtat('expire');
      setMessage('Ce QR a expiré. Affichez-en un nouveau.');
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [mode, expiresAtMs, etat]);

  if (mode === 'ordinateur') {
    return (
      <>
        <h1>Ajouter cet appareil</h1>
        <p>
          {MESSAGE_QR} Après votre confirmation sur le premier appareil, cet appareil sera connecté automatiquement.
        </p>
        {qrUrl && etat !== 'expire' && (
          <div className="pairing-qr-panel mt20" aria-label="QR à autoriser depuis le premier appareil">
            <div className="pairing-qr-image">
              <QRCodeSVG value={qrUrl} size={220} includeMargin aria-label="Code QR à scanner avec le premier appareil connecté" />
            </div>
            <p className="small muted mt12">Ce code est temporaire et ne peut être utilisé qu’une seule fois.</p>
          </div>
        )}
        {message && <div className={`banner ${etat === 'ok' ? 'ok' : etat === 'erreur' || etat === 'expire' ? 'err' : 'info'} mt16`} role={etat === 'erreur' || etat === 'expire' ? 'alert' : 'status'}><span>{message}</span></div>}
        {(etat === 'erreur' || etat === 'expire') && (
          <button type="button" className="btn btn-primary mt16" onClick={() => void demanderQr(true)}>
            Afficher un nouveau QR
          </button>
        )}
      </>
    );
  }

  if (mode === 'autoriser') {
    return (
      <>
        <h1>Autoriser cet appareil</h1>
        <p>
          Vous avez scanné le QR affiché par un appareil sans caméra arrière. Confirmez depuis votre premier appareil déjà connecté pour lui ouvrir le deuxième emplacement de votre compte.
        </p>
        {message && <div className={`banner ${etat === 'ok' ? 'ok' : etat === 'erreur' || etat === 'expire' ? 'err' : 'info'} mt16`} role={etat === 'erreur' || etat === 'expire' ? 'alert' : 'status'}><span>{message}</span></div>}
        {etat !== 'ok' && (
          <button type="button" className="btn btn-primary mt16" onClick={() => void autoriserOrdinateur()} disabled={!code || etat === 'en-cours'}>
            {etat === 'en-cours' ? 'Autorisation en cours…' : 'Autoriser cet appareil'}
          </button>
        )}
      </>
    );
  }

  return (
    <>
      <h1>Ajouter cet appareil</h1>
      <p>
        Vous venez de scanner un QR affiché sur votre premier appareil déjà connecté.
        Cela ajoutera cet appareil à votre compte.
      </p>
      {message && <div className={`banner ${etat === 'ok' ? 'ok' : 'err'} mt16`} role={etat === 'ok' ? 'status' : 'alert'}><span>{message}</span></div>}
      {etat !== 'ok' && (
        <button type="button" className="btn btn-primary mt16" onClick={() => void ajouterCetAppareil()} disabled={!code || etat === 'en-cours'}>
          {etat === 'en-cours' ? 'Ajout en cours…' : 'Ajouter cet appareil'}
        </button>
      )}
    </>
  );
}

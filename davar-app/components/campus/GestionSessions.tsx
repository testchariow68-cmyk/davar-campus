'use client';

import { useEffect, useRef, useState } from 'react';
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

type PairingStatus = 'pending' | 'expired' | 'consumed';

function dateLisible(timestamp: number): string {
  if (!timestamp) return 'date non disponible';
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(timestamp));
}

function codeDepuisUrl(value: string): string | null {
  try {
    return new URL(value, window.location.origin).searchParams.get('code');
  } catch {
    return null;
  }
}

/**
 * Inventaire des appareils et ajout par QR. La révocation de l’autre appareil
 * reste ici, jamais dans le menu d’un dashboard : le bouton de déconnexion
 * global ne concerne que l’appareil actuel. Cette révocation retire l’accès
 * de l’autre appareil sans créer un second bouton de sortie.
 */
export function GestionSessions() {
  const [appareils, setAppareils] = useState<AppareilItem[]>([]);
  const [peutAjouter, setPeutAjouter] = useState(false);
  const [chargement, setChargement] = useState(true);
  const [generation, setGeneration] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [revocation, setRevocation] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [qrExpireLe, setQrExpireLe] = useState<number | null>(null);
  const [qrExpire, setQrExpire] = useState(false);
  const [qrActualise, setQrActualise] = useState(false);
  const [lienAppareil, setLienAppareil] = useState<string | null>(null);
  const [lienCopie, setLienCopie] = useState(false);
  const [partageDisponible, setPartageDisponible] = useState(false);
  const qrFermerRef = useRef<HTMLButtonElement>(null);
  const qrOuvertAvantRef = useRef(false);

  async function annulerQrServeur(url = qrUrl) {
    const code = url ? codeDepuisUrl(url) : null;
    if (!code) return;
    try {
      await fetch('/api/auth/appairage', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'annuler', code }),
      });
    } catch {
      // La fermeture visuelle reste immédiate ; le défi expire de toute façon
      // rapidement si le réseau ne répond pas.
    }
  }

  function fermerQr() {
    void annulerQrServeur();
    setQrUrl(null);
    setQrExpireLe(null);
    setQrExpire(false);
    setQrActualise(false);
  }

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
      if (count >= 2 && qrUrl) {
        setQrUrl(null);
        setQrExpireLe(null);
        setQrExpire(false);
        setMessage('Le nouvel appareil est connecté. Cet écran d’appairage est fermé.');
      }
    } catch {
      setMessage('Vos appareils ne sont pas disponibles pour le moment.');
    } finally {
      if (!silencieux) setChargement(false);
    }
  }

  useEffect(() => {
    setLienAppareil(`${window.location.origin}/appairage`);
    setPartageDisponible(typeof navigator.share === 'function');
  }, []);

  useEffect(() => {
    setLienCopie(false);
  }, [lienAppareil]);

  useEffect(() => {
    void charger();
    // Le chargement initial est volontairement unique ; les vérifications du
    // QR utilisent ensuite le code précis affiché à l’écran.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const etaitOuvert = qrOuvertAvantRef.current;
    qrOuvertAvantRef.current = Boolean(qrUrl);
    if (!qrUrl) {
      if (!etaitOuvert) return undefined;
      const timer = window.setTimeout(() => {
        document.querySelector<HTMLButtonElement>('[data-pairing-trigger="true"]')?.focus();
      }, 0);
      return () => window.clearTimeout(timer);
    }
    qrFermerRef.current?.focus();
    const fermerAvecEchap = (event: KeyboardEvent) => {
      if (event.key === 'Escape') fermerQr();
    };
    document.addEventListener('keydown', fermerAvecEchap);
    return () => document.removeEventListener('keydown', fermerAvecEchap);
    // `fermerQr` lit le code courant et ne doit pas recréer l'écouteur à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrUrl]);

  useEffect(() => {
    if (!qrUrl || !qrExpireLe || qrExpire) return undefined;
    const remaining = Math.max(0, qrExpireLe - Date.now());
    const timer = window.setTimeout(() => {
      setQrExpire(true);
      setMessage(null);
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [qrUrl, qrExpireLe, qrExpire]);

  // Le nouveau QR et l’icône arrivent ensemble, avec une animation courte :
  // l’action reste visible au lieu de disparaître brutalement après le clic.
  useEffect(() => {
    if (!qrActualise) return undefined;
    const timer = window.setTimeout(() => setQrActualise(false), 650);
    return () => window.clearTimeout(timer);
  }, [qrActualise]);

  useEffect(() => {
    if (!qrUrl || qrExpire) return undefined;
    const code = codeDepuisUrl(qrUrl);
    if (!code) {
      setQrExpire(true);
      return undefined;
    }
    const pairingCode = code;
    let vivant = true;
    async function verifierEtat() {
      try {
        const response = await fetch(`/api/auth/appairage?code=${encodeURIComponent(pairingCode)}`, { cache: 'no-store' });
        const payload = (await response.json().catch(() => ({}))) as { status?: PairingStatus };
        if (!vivant) return;
        if (payload.status === 'consumed') {
          setQrUrl(null);
          setQrExpireLe(null);
          setQrExpire(false);
          setQrActualise(false);
          setPeutAjouter(false);
          setMessage('Le nouvel appareil est connecté. Cet écran d’appairage est fermé.');
          await charger(true);
        } else if (payload.status === 'expired') {
          setQrExpire(true);
          setMessage(null);
        }
      } catch {
        // Une lecture de statut manquée ne ferme jamais le QR : la prochaine
        // vérification reprend sans interrompre l’ajout.
      }
    }
    void verifierEtat();
    const timer = window.setInterval(() => void verifierEtat(), 1500);
    return () => {
      vivant = false;
      window.clearInterval(timer);
    };
    // `charger` lit la session courante et ne doit pas relancer cet effet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrUrl, qrExpire]);

  async function genererQr() {
    if (!peutAjouter || generation) return;
    setGeneration(true);
    await annulerQrServeur();
    setQrActualise(false);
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
            ? 'Deux appareils sont déjà enregistrés. Révoquez l’autre appareil depuis cet inventaire avant d’en ajouter un nouveau.'
            : 'Le QR ne peut pas être généré pour le moment.'
        );
        return;
      }
      setQrUrl(payload.pairingUrl);
      // L’expiration est une décision serveur. Si l’horodatage manque, le
      // polling reste la source de vérité au lieu d’inventer une durée côté UI.
      setQrExpireLe(typeof payload.expiresAtMs === 'number' ? payload.expiresAtMs : null);
      setQrExpire(false);
      setQrActualise(true);
      setMessage(null);
    } catch {
      setMessage('Le QR ne peut pas être généré pour le moment.');
    } finally {
      setGeneration(false);
    }
  }

  async function copierLienAppareil() {
    if (!lienAppareil) return;
    try {
      await navigator.clipboard.writeText(lienAppareil);
      setLienCopie(true);
      setMessage('Lien copié. Ouvrez-le sur l’appareil à ajouter, puis scannez son QR avec ce téléphone.');
    } catch {
      setMessage(`Copiez ce lien sur l’appareil à ajouter : ${lienAppareil}`);
    }
  }

  async function partagerLienAppareil() {
    if (!lienAppareil || typeof navigator.share !== 'function') return;
    try {
      await navigator.share({
        title: 'Ajouter un appareil au campus',
        text: 'Ouvrez ce lien sur l’appareil à ajouter. Il affichera un QR à scanner avec votre téléphone connecté.',
        url: lienAppareil,
      });
    } catch {
      // Fermer la feuille de partage n’est pas une erreur.
    }
  }

  async function revokerAutreAppareil(id: string) {
    setRevocation(id);
    try {
      const response = await fetch('/api/auth/sessions', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: id }),
      });
      if (!response.ok) {
        setMessage('L’accès de l’autre appareil n’a pas pu être révoqué.');
        return;
      }
      setAppareils((anciens) => anciens.filter((appareil) => appareil.id !== id));
      setPeutAjouter(true);
      setQrUrl(null);
      setQrExpireLe(null);
      setQrExpire(false);
      setQrActualise(false);
      setMessage('L’accès de l’autre appareil a été révoqué. Vous pouvez générer un nouveau QR.');
    } catch {
      setMessage('L’accès de l’autre appareil n’a pas pu être révoqué.');
    } finally {
      setRevocation(null);
    }
  }

  return (
    <section className="settings-subpage session-management" aria-labelledby="appareils-titre">
      <div className="settings-section-heading">
        <div>
          <div className="eyebrow mb8">Appareils</div>
          <h2 id="appareils-titre" className="h3">Vos appareils connectés</h2>
        </div>
        <span className="settings-count">{appareils.length}/2</span>
      </div>
      <p className="small muted settings-lead">
        Deux appareils au maximum peuvent rester connectés. Le navigateur et le système vous aident à reconnaître chaque contexte.
      </p>
      {chargement ? (
        <p className="small muted mt16">Chargement de vos appareils…</p>
      ) : appareils.length === 0 ? (
        <p className="small muted mt16">Aucun appareil connecté à afficher.</p>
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
                  className="btn btn-sm btn-danger-ghost"
                  onClick={() => void revokerAutreAppareil(appareil.id)}
                  disabled={revocation === appareil.id}
                >
                  {revocation === appareil.id ? 'Révocation…' : 'Révoquer l’accès'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {peutAjouter && !qrUrl && (
        <div className="settings-action-row mt16">
          <button type="button" className="btn btn-primary" data-pairing-trigger="true" onClick={() => void genererQr()} disabled={generation}>
            {generation ? 'Préparation du QR…' : 'Ajouter un appareil'}
          </button>
          <p className="small faint">Téléphone ou tablette : générez un QR ici, puis scannez-le avec le nouvel appareil.</p>
        </div>
      )}

      {peutAjouter && !qrUrl && (
        <div className="pairing-device-help pairing-device-help-compact mt16" aria-labelledby="appareil-sans-camera-titre">
          <div className="eyebrow" id="appareil-sans-camera-titre">Appareil sans caméra arrière</div>
          <p className="small muted mt8">Ouvrez ce lien sur l’appareil à ajouter. Il affichera un QR à scanner avec ce téléphone.</p>
          <code className="pairing-device-link">{lienAppareil ?? 'Préparation du lien…'}</code>
          <div className="pairing-device-actions mt10">
            <button type="button" className="btn btn-sm" onClick={() => void copierLienAppareil()} disabled={!lienAppareil}>
              {lienCopie ? 'Lien copié' : 'Copier le lien'}
            </button>
            {partageDisponible && (
              <button type="button" className="btn btn-sm" onClick={() => void partagerLienAppareil()} disabled={!lienAppareil}>
                Envoyer le lien
              </button>
            )}
          </div>
          <p className="xs faint mt8">Le lien ne connecte personne : le scan du QR reste obligatoire.</p>
        </div>
      )}

      {!peutAjouter && appareils.length >= 2 && !qrUrl && (
        <p className="small faint mt16">Les deux emplacements sont utilisés. Révoquez l’autre appareil pour en ajouter un nouveau.</p>
      )}

      {qrUrl && (
        <div
          className="pairing-qr-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) fermerQr();
          }}
        >
          <div className="pairing-qr-modal" role="dialog" aria-modal="true" aria-labelledby="qr-ajout-titre">
            <div className="pairing-qr-modal-head">
              <div>
                <div className="eyebrow">Ajout sécurisé</div>
                <h3 id="qr-ajout-titre">Scannez avec le premier appareil</h3>
              </div>
              <button
                ref={qrFermerRef}
                type="button"
                className="icon-btn"
                onClick={fermerQr}
                aria-label="Fermer le code QR"
                title="Fermer"
              >
                <Icon nom="x" taille={18} />
              </button>
            </div>
            <p className="small muted pairing-qr-modal-intro">
              Le premier appareil déjà connecté scanne ce QR. Il est temporaire, à usage unique et protégé par votre session.
            </p>
            <div className={`pairing-qr-image${qrActualise ? ' is-updated' : ''}`}>
              <QRCodeSVG value={qrUrl} size={220} includeMargin aria-label="Code QR pour ajouter un appareil" />
            </div>
            {qrExpire && <p className="small pairing-expired-note" role="status" aria-live="polite">Ce code QR a expiré.</p>}
            <div className="pairing-qr-modal-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={fermerQr}>Fermer</button>
              <button
                type="button"
                className={`pairing-refresh mt12 btn btn-primary btn-sm${generation ? ' is-loading' : qrActualise ? ' is-updated' : ''}`}
                onClick={() => void genererQr()}
                disabled={generation}
                aria-label="Actualiser le code QR"
                aria-busy={generation}
              >
                <Icon nom="refresh" taille={22} /> Nouveau QR
              </button>
            </div>
          </div>
        </div>
      )}

      {message && <p className="small muted mt16" role="status" aria-live="polite">{message}</p>}
    </section>
  );
}

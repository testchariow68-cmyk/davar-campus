'use client';

import { useState } from 'react';

export function AppairageAppareil({ code }: { code: string }) {
  const [etat, setEtat] = useState<'pret' | 'en-cours' | 'ok' | 'erreur'>(code ? 'pret' : 'erreur');
  const [message, setMessage] = useState<string | null>(code ? null : 'Ce lien ne contient pas de code d’ajout.');

  async function ajouterCetAppareil() {
    if (!code || etat === 'en-cours') return;
    setEtat('en-cours');
    setMessage(null);
    try {
      const response = await fetch('/api/auth/appairage', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'utiliser', code }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string; role?: string };
      if (!response.ok) {
        setEtat('erreur');
        setMessage(
          payload.error === 'device_limit_reached'
            ? 'Deux appareils sont déjà enregistrés. Déconnectez l’autre appareil depuis Paramètres > Appareils.'
            : 'Ce QR n’est plus valide. Demandez un nouveau code depuis votre premier appareil déjà connecté.'
        );
        return;
      }
      setEtat('ok');
      setMessage('Cet appareil est maintenant connecté.');
      const destination = payload.role === 'admin' || payload.role === 'staff' ? '/direction' : '/campus';
      window.setTimeout(() => window.location.assign(destination), 500);
    } catch {
      setEtat('erreur');
      setMessage('La connexion de cet appareil est momentanément indisponible. Réessayez.');
    }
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

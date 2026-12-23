'use client';

import { useState } from 'react';
import { routeApresConnexion } from '@/lib/role-route';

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
      const payload = (await response.json().catch(() => ({}))) as { error?: string; role?: 'student' | 'staff' | 'admin' };
      if (!response.ok) {
        setEtat('erreur');
        setMessage(
          payload.error === 'device_limit_reached'
            ? 'Deux appareils sont déjà enregistrés. Révoquez l’accès de l’autre appareil depuis Paramètres > Appareils.'
            : 'Ce QR n’est plus valide. Demandez un nouveau code depuis votre premier appareil déjà connecté.'
        );
        return;
      }
      const destination = routeApresConnexion(payload.role);
      if (destination === '/connexion') {
        setEtat('erreur');
        setMessage('Le rôle de ce compte ne permet pas de choisir un espace automatiquement.');
        return;
      }
      setEtat('ok');
      setMessage(destination === '/campus' ? 'Cet appareil est maintenant connecté à votre campus.' : 'Cet appareil est maintenant connecté à la direction.');
      window.setTimeout(() => window.location.assign(destination), 300);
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

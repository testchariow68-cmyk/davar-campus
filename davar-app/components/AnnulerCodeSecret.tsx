'use client';

import { useState } from 'react';
import { Icon } from './campus/Icon';

/** Confirmation explicite : ouvrir le lien ne suffit jamais à modifier le compte. */
export function AnnulerCodeSecret({ token, nom, valide }: { token: string; nom: string | null; valide: boolean }) {
  const [enCours, setEnCours] = useState(false);
  const [termine, setTermine] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function annuler() {
    setEnCours(true);
    setErreur(null);
    try {
      const reponse = await fetch('/api/auth/annuler-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const donnees = (await reponse.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!reponse.ok || !donnees.ok) {
        setErreur(donnees.message ?? 'Ce lien n’est plus valable.');
        return;
      }
      setTermine(true);
    } catch {
      setErreur('Impossible de joindre le Campus. Réessayez dans un instant.');
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="login-glass">
      <div className="lg-bloc">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="lg-anneau" src="/campus-anneau.svg" alt="DAVAR ACADÉMIE CAMPUS" />
        <div className="lg-brand-name">DAVAR ACADÉMIE</div>
        <p className="lg-slogan">L’école de l’excellence oratoire</p>
      </div>
      <div className="gcard">
        <div style={{ display: 'flex', justifyContent: 'center', color: '#D9B662', marginBottom: 10 }}>
          <Icon nom={termine ? 'shieldCheck' : 'shield'} taille={28} />
        </div>
        {termine ? (
          <>
            <h1>Votre ancien code PIN est rétabli</h1>
            <p>
              Le changement a été annulé. Toutes les sessions ouvertes ont été fermées : reconnectez-vous avec votre ancien code PIN.
            </p>
            <a className="btn btn-primary mt16" href="/connexion">Revenir à la connexion</a>
          </>
        ) : (
          <>
            <h1>Annuler le changement de code PIN</h1>
            {valide ? (
              <>
                <p>
                  {nom ? `${nom}, ` : ''}vous avez demandé l’annulation du dernier changement de code PIN.
                </p>
                <p className="small">
                  Confirmez seulement si vous n’êtes pas à l’origine de cette action. Votre ancien code sera restauré et les sessions ouvertes seront fermées.
                </p>
                <button className="btn btn-danger mt16" type="button" onClick={() => void annuler()} disabled={enCours}>
                  <Icon nom="shieldCheck" taille={15} />
                  {enCours ? 'Restauration…' : 'Restaurer mon ancien code PIN'}
                </button>
              </>
            ) : (
              <p>Ce lien de sécurité est expiré, déjà utilisé ou ne correspond plus au dernier changement de code.</p>
            )}
            {erreur && <p className="profile-message-error small mt16" role="alert">{erreur}</p>}
          </>
        )}
      </div>
      <div className="lg-pied">
        <div className="gl-foot">© 2026 Davar Académie — Abidjan, Côte d’Ivoire</div>
      </div>
    </div>
  );
}

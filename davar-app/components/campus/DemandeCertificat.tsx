'use client';

import { useMemo, useState } from 'react';
import { Icon } from './Icon';

export type FormationCertificat = {
  id: string;
  titre: string;
  dejaCertifiee: boolean;
  dejaDemande: boolean;
  progression: number;
  terminee: boolean;
  active?: boolean;
};

/** Formulaire centré : les formations incomplètes restent visibles, mais inactives. */
export function DemandeCertificat({
  formations,
  activeId,
  onSubmitted,
}: {
  formations: FormationCertificat[];
  activeId?: string | null;
  onSubmitted?: (formationId: string, requestId: string | undefined) => void;
}) {
  const eligibles = formations.filter((formation) => formation.terminee && !formation.dejaCertifiee && !formation.dejaDemande);
  const premiere = useMemo(
    () => activeId && formations.some((formation) => formation.id === activeId) ? activeId : eligibles[0]?.id ?? formations[0]?.id ?? null,
    [activeId, formations, eligibles]
  );
  const [selection, setSelection] = useState<string | null>(premiere);
  const [ouvert, setOuvert] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ texte: string; ok: boolean } | null>(null);

  const choisie = formations.find((formation) => formation.id === selection) ?? null;

  async function demander() {
    if (!choisie || !choisie.terminee || choisie.dejaCertifiee || choisie.dejaDemande) return;
    setEnCours(true);
    setMessage(null);
    try {
      const reponse = await fetch('/api/campus/certificat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formationId: choisie.id }),
      });
      const donnees = (await reponse.json().catch(() => ({}))) as { ok?: boolean; message?: string; requestId?: string };
      setMessage({
        texte: donnees.message ?? (donnees.ok ? 'Demande transmise.' : 'La demande n’a pas abouti.'),
        ok: Boolean(donnees.ok),
      });
      if (donnees.ok) onSubmitted?.(choisie.id, donnees.requestId);
    } catch {
      setMessage({ texte: 'Le réseau n’a pas répondu. Réessayez dans un instant.', ok: false });
    } finally {
      setEnCours(false);
    }
  }

  if (formations.length === 0) return null;

  return (
    <div className="card card-pad cert-request-card">
      <div className="eyebrow mb8">Nouvelle demande</div>
      <h2>Demander mon certificat</h2>
      <p className="small muted mt8">
        Choisissez une formation terminée. Votre nom tel qu’il figure sur votre profil sera celui du certificat.
      </p>

      <div className="cert-picker-wrap">
        <button
          type="button"
          className="cert-picker-trigger"
          aria-haspopup="listbox"
          aria-expanded={ouvert}
          onClick={() => setOuvert((etat) => !etat)}
        >
          <span className="wrap">
            <b>{choisie?.titre ?? 'Choisir une formation'}</b>
            <small>{choisie ? `${choisie.progression} % de progression` : 'Aucune formation sélectionnée'}</small>
          </span>
          <Icon nom="chevD" taille={15} />
        </button>
        {ouvert && (
          <div className="cert-picker-options" role="listbox" aria-label="Formation du certificat">
            {formations.map((formation) => {
              const inactive = !formation.terminee || formation.dejaCertifiee || formation.dejaDemande;
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={formation.id === selection}
                  key={formation.id}
                  className={`cert-picker-option${formation.id === selection ? ' selected' : ''}`}
                  disabled={inactive}
                  onClick={() => {
                    setSelection(formation.id);
                    setOuvert(false);
                    setMessage(null);
                  }}
                >
                  <span className="wrap">
                    <b>{formation.titre}</b>
                    <small>
                      {formation.dejaCertifiee
                        ? 'Certificat déjà délivré'
                        : formation.dejaDemande
                          ? 'Demande déjà en attente'
                          : formation.terminee
                            ? 'Formation terminée'
                            : `Formation en cours · ${formation.progression} %`}
                    </small>
                  </span>
                  {formation.active && <span className="badge b-violet">active</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="cert-request-actions">
        <button className="btn btn-primary" type="button" disabled={!choisie?.terminee || choisie.dejaCertifiee || choisie.dejaDemande || enCours} onClick={() => void demander()}>
          <Icon nom="award" taille={15} /> {enCours ? 'Transmission…' : 'Envoyer ma demande'}
        </button>
      </div>
      {message && <p className={`small mt12 ${message.ok ? 'profile-message-ok' : 'profile-message-error'}`} role="status">{message.texte}</p>}
    </div>
  );
}

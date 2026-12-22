'use client';

import { useState } from 'react';

type Champs = {
  'paiement.fedapay.actif': '0' | '1';
};

/** Le tableau Direction ne reçoit aucun secret : il ne règle que l'activation. */
export function PaiementAdmin({ initiaux }: { initiaux: Record<string, string> }) {
  const [actif, setActif] = useState<Champs['paiement.fedapay.actif']>(
    initiaux['paiement.fedapay.actif'] === '1' ? '1' : '0'
  );
  const [note, setNote] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const environnementConfigure = initiaux['paiement.fedapay.environnementConfigure'] === '1';
  const environnement = initiaux['paiement.fedapay.environnement'] === 'live' ? 'live' : 'sandbox';
  const cleEnPlace = initiaux['paiement.fedapay.cleConfiguree'] === '1';
  const publiqueEnPlace = initiaux['paiement.fedapay.publiqueConfiguree'] === '1';
  const secretEnPlace = initiaux['paiement.fedapay.webhookConfigure'] === '1';
  const pret = actif === '1' && environnementConfigure && cleEnPlace && publiqueEnPlace && secretEnPlace;

  async function enregistrer() {
    setNote(null);
    setErreur(null);
    setEnCours(true);
    try {
      const reponse = await fetch('/api/direction/systeme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reglages', reglages: { 'paiement.fedapay.actif': actif } }),
      });
      const donnees = (await reponse.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!reponse.ok || !donnees.ok) setErreur(donnees.message ?? 'Enregistrement refusé.');
      else setNote(donnees.message ?? 'Activation FedaPay enregistrée.');
    } catch {
      setErreur('Service momentanément indisponible.');
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="card card-pad">
      <div className="row between mb8" style={{ gap: 10, flexWrap: 'wrap' }}>
        <h3 className="mb4">Paiement FedaPay</h3>
        <span className={`dv-tag ${pret ? 'open' : 'closed'}`}>
          {pret ? 'ouvert aux paiements' : 'fermé — aucun encaissement'}
        </span>
      </div>
      <p className="small muted mb16">
        FedaPay présente les moyens activés sur votre compte dans son checkout sécurisé : Mobile Money, cartes et
        autres moyens disponibles. DAVAR ne filtre pas le moyen de paiement et ne collecte ni numéro de carte ni
        numéro mobile. Les montants, la devise et la formation sont toujours relus dans le catalogue serveur.
      </p>

      <div className="eyebrow mb8">État des bindings serveur</div>
      <div className="grid g2" style={{ gap: 8 }}>
        <div className="small">FEDAPAY_ENVIRONMENT <b>{environnementConfigure ? `${environnement} ✓` : 'absent'}</b></div>
        <div className="small">FEDAPAY_API_KEY <b>{cleEnPlace ? 'en place ✓' : 'absente'}</b></div>
        <div className="small">FEDAPAY_PUBLIC_KEY <b>{publiqueEnPlace ? 'en place ✓' : 'absente'}</b></div>
        <div className="small">FEDAPAY_WEBHOOK_SECRET <b>{secretEnPlace ? 'en place ✓' : 'absent'}</b></div>
      </div>
      <p className="xs faint mt8">
        Ces quatre valeurs se posent uniquement dans les secrets/bindings du serveur. Elles ne sont ni saisies ici, ni
        enregistrées dans Turso, ni renvoyées au navigateur.
      </p>

      <div className="divider" />
      <label className="row small mb16" style={{ gap: 8, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={actif === '1'}
          onChange={(evenement) => setActif(evenement.target.checked ? '1' : '0')}
        />
        <span>Activer FedaPay après la recette sandbox du moyen choisi et du webhook signé.</span>
      </label>

      <div className="banner info">
        <span className="small">
          Dans FedaPay, déclarez cette URL webhook :{' '}
          <span className="kbd">https://VOTRE-DOMAINE/api/fedapay/webhook</span>. Le serveur vérifie la signature
          HMAC <span className="kbd">t=…,s=…</span>, relit la transaction et dédoublonne chaque événement avant
          d'ouvrir une formation.
        </span>
      </div>

      <div className="row mt16" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn btn-primary btn-sm" type="button" disabled={enCours} onClick={() => void enregistrer()}>
          {enCours ? 'Enregistrement…' : 'Enregistrer l’activation'}
        </button>
        <span className="xs faint">Les bindings restent inchangés depuis cette page.</span>
      </div>

      {note && <div className="banner ok mt16" role="status"><span>{note}</span></div>}
      {erreur && <div className="banner err mt16" role="alert"><span>{erreur}</span></div>}
    </div>
  );
}

'use client';

import { useState } from 'react';

type Champs = {
  'paiement.fedapay.actif': '0' | '1';
  'paiement.fedapay.environnement': 'sandbox' | 'live';
  'paiement.fedapay.cle': string;
  'paiement.fedapay.publique': string;
  'paiement.fedapay.webhook': string;
};

/** Configuration FedaPay sans jamais afficher une valeur de secret existante. */
export function PaiementAdmin({ initiaux }: { initiaux: Record<string, string> }) {
  const [champs, setChamps] = useState<Champs>(() => ({
    'paiement.fedapay.actif': initiaux['paiement.fedapay.actif'] === '1' ? '1' : '0',
    'paiement.fedapay.environnement': initiaux['paiement.fedapay.environnement'] === 'live' ? 'live' : 'sandbox',
    // Les secrets déjà posés ne sont jamais envoyés au navigateur : un champ
    // vide signifie « conserver la valeur serveur », et une nouvelle saisie
    // sert uniquement à la rotation.
    'paiement.fedapay.cle': '',
    'paiement.fedapay.publique': '',
    'paiement.fedapay.webhook': '',
  }));
  const [note, setNote] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const actif = champs['paiement.fedapay.actif'] === '1';
  const cleEnPlace = champs['paiement.fedapay.cle'].trim().length > 0 || initiaux['paiement.fedapay.cleConfiguree'] === '1';
  const publiqueEnPlace = champs['paiement.fedapay.publique'].trim().length > 0 || initiaux['paiement.fedapay.publiqueConfiguree'] === '1';
  const secretEnPlace = champs['paiement.fedapay.webhook'].trim().length > 0 || initiaux['paiement.fedapay.webhookConfigure'] === '1';
  const pret = actif && cleEnPlace && publiqueEnPlace && secretEnPlace;

  function changer(cle: keyof Champs, valeur: string) {
    setChamps((precedents) => ({ ...precedents, [cle]: valeur }));
  }

  async function enregistrer() {
    setNote(null);
    setErreur(null);
    setEnCours(true);
    try {
      const reponse = await fetch('/api/direction/systeme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reglages', reglages: champs }),
      });
      const donnees = (await reponse.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!reponse.ok || !donnees.ok) setErreur(donnees.message ?? 'Enregistrement refusé.');
      else setNote(donnees.message ?? 'Configuration FedaPay enregistrée.');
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
        FedaPay affiche sa propre fenêtre de paiement pour les cartes et les moyens mobile money disponibles.
        DAVAR ne collecte ni numéro de carte ni numéro mobile. Les montants et la formation sont toujours relus dans le
        catalogue serveur.
      </p>

      <div className="eyebrow mb8">FedaPay — sandbox ou production</div>
      <label className="row small mb16" style={{ gap: 8, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={actif}
          onChange={(evenement) => changer('paiement.fedapay.actif', evenement.target.checked ? '1' : '0')}
        />
        <span>Activer FedaPay après avoir posé la clé API, la clé publique et le secret de webhook.</span>
      </label>

      <div className="grid g2" style={{ gap: 12 }}>
        <label style={{ display: 'block' }}>
          <span className="eyebrow" style={{ display: 'block', marginBottom: 4 }}>Environnement</span>
          <select
            className="inp"
            value={champs['paiement.fedapay.environnement']}
            onChange={(evenement) => changer('paiement.fedapay.environnement', evenement.target.value)}
          >
            <option value="sandbox">Sandbox — tests</option>
            <option value="live">Live — production</option>
          </select>
        </label>
        <label style={{ display: 'block' }}>
          <span className="eyebrow" style={{ display: 'block', marginBottom: 4 }}>Clé publique FedaPay</span>
          <input
            className="inp"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="pk_sandbox_… ou pk_live_…"
            style={{ fontFamily: 'ui-monospace, monospace' }}
            value={champs['paiement.fedapay.publique']}
            onChange={(evenement) => changer('paiement.fedapay.publique', evenement.target.value)}
          />
        </label>
        <label style={{ display: 'block' }}>
          <span className="eyebrow" style={{ display: 'block', marginBottom: 4 }}>
            Clé API secrète <span className="xs faint">(serveur uniquement)</span>
          </span>
          <input
            className="inp"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="sk_sandbox_… ou sk_live_…"
            style={{ fontFamily: 'ui-monospace, monospace' }}
            value={champs['paiement.fedapay.cle']}
            onChange={(evenement) => changer('paiement.fedapay.cle', evenement.target.value)}
          />
        </label>
        <label style={{ display: 'block' }}>
          <span className="eyebrow" style={{ display: 'block', marginBottom: 4 }}>
            Secret de signature webhook <span className="xs faint">(serveur uniquement)</span>
          </span>
          <input
            className="inp"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="wh_…"
            style={{ fontFamily: 'ui-monospace, monospace' }}
            value={champs['paiement.fedapay.webhook']}
            onChange={(evenement) => changer('paiement.fedapay.webhook', evenement.target.value)}
          />
        </label>
      </div>

      <div className="banner info mt16">
        <span className="small">
          Dans FedaPay, autorisez le domaine du campus pour Checkout.js et déclarez cette URL webhook :{' '}
          <span className="kbd">https://VOTRE-DOMAINE/api/fedapay/webhook</span>. Le serveur vérifie la signature
          HMAC <span className="kbd">t=…,s=…</span>, relit la transaction auprès de FedaPay et dédoublonne chaque
          événement avant d’ouvrir une formation.
        </span>
      </div>

      <div className="row mt16" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn btn-primary btn-sm" disabled={enCours} onClick={enregistrer}>
          Enregistrer la configuration
        </button>
        <span className="xs faint">
          API {cleEnPlace ? 'en place ✓' : 'absente'} · publique {publiqueEnPlace ? 'en place ✓' : 'absente'} · webhook{' '}
          {secretEnPlace ? 'en place ✓' : 'absent'}
        </span>
      </div>

      {note && <div className="banner ok mt16" role="status"><span>{note}</span></div>}
      {erreur && <div className="banner err mt16" role="alert"><span>{erreur}</span></div>}
    </div>
  );
}

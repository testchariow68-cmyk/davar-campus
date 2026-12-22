'use client';

import { useEffect, useState } from 'react';
import { deriveClientKey, fetchDerivationParameters } from '@/lib/client/derive';
import { Icon } from '@/components/campus/Icon';

type Facture = {
  numero: string;
  reference: string;
  acheteur: string;
  formation: string;
  montant: string;
  devise: string;
  verifieeLeMs: number;
};

type LigneJournal = { kind: string; rows: number; atMs: number };

const TYPES: Array<{ cle: string; libelle: string; detail: string }> = [
  { cle: 'etudiants', libelle: 'Étudiants', detail: 'Nom, e-mail, statut, formations' },
  { cle: 'ventes', libelle: 'Ventes', detail: 'Références, montants, acheteurs' },
  { cle: 'progressions', libelle: 'Progressions', detail: 'Leçons faites par étudiant et par formation' },
  { cle: 'avis', libelle: 'Avis', detail: 'Les avis écrits reçus' },
  { cle: 'certifications', libelle: 'Certifications', detail: 'Codes, titulaires, dates' },
  { cle: 'devoirs', libelle: 'Devoirs rendus', detail: 'Statuts, notes, retours' },
];

/**
 * EXPORTS ET FACTURES — « derrière le mot de passe ».
 *
 * Rien ne sort sans le mot de passe du propriétaire, même s'il est déjà connecté :
 * c'est le geste qui protège les données de ses étudiants. Chaque sortie est notée
 * dans un journal qu'il peut relire ici même.
 */
export function ExportsAdmin({ journalInitial, email }: { journalInitial: LigneJournal[]; email: string }) {
  const [motDePasse, setMotDePasse] = useState('');
  const [ouvert, setOuvert] = useState(false);
  const [journal, setJournal] = useState(journalInitial);
  const [note, setNote] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [factures, setFactures] = useState<Facture[] | null>(null);
  const [factureTexte, setFactureTexte] = useState<string | null>(null);

  useEffect(() => {
    let reverrouille = false;

    function fermerCoteServeur() {
      if (reverrouille || typeof window === 'undefined') return;
      reverrouille = true;
      const corps = JSON.stringify({ action: 'fermer' });
      const paquet = new Blob([corps], { type: 'application/json' });
      try {
        if (navigator.sendBeacon?.('/api/direction/export', paquet)) return;
      } catch {
        // Le repli keepalive ci-dessous couvre les navigateurs sans Beacon.
      }
      void fetch('/api/direction/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: corps,
        keepalive: true,
      }).catch(() => undefined);
    }

    // `pagehide` couvre fermeture/actualisation ; le nettoyage React couvre la
    // navigation interne Next. Le cookie HttpOnly est donc révoqué même après
    // un déverrouillage réussi, au lieu de rester actif en arrière-plan.
    window.addEventListener('pagehide', fermerCoteServeur);
    return () => {
      window.removeEventListener('pagehide', fermerCoteServeur);
      fermerCoteServeur();
    };
  }, []);

  type ReponseApi = {
    ok?: boolean;
    message?: string;
    error?: string;
    nom?: string;
    contenu?: string;
    lignes?: number;
    factures?: Facture[];
    texte?: string;
    journal?: LigneJournal[];
  };

  async function preuveProprietaire(): Promise<string> {
    const parametres = await fetchDerivationParameters(email);
    if (!parametres.ok) throw new Error('Les paramètres de sécurité sont indisponibles.');
    if (parametres.parameters.scheme === 'client-v1') {
      return deriveClientKey(motDePasse, parametres.parameters);
    }
    return motDePasse;
  }

  async function appeler(corps: Record<string, unknown>): Promise<ReponseApi> {
    try {
      // La preuve n'est nécessaire qu'à l'entrée. Tant que cette page reste
      // montée, le cookie HttpOnly permet les actions sans renvoyer le mot de
      // passe ni sa dérivée ; sa sortie le révoque via pagehide/nettoyage.
      const preuve = ouvert ? '' : await preuveProprietaire();
      const reponse = await fetch('/api/direction/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...corps, motDePasse: preuve }),
      });
      return (await reponse.json().catch(() => ({}))) as ReponseApi;
    } catch (cause) {
      return { ok: false, message: cause instanceof Error ? cause.message : 'Vérification impossible.' };
    }
  }

  async function ouvrir() {
    setErreur(null);
    setNote(null);
    setEnCours('ouvrir');
    try {
      const donnees = await appeler({ action: 'ouvrir' });
      if (!donnees.ok) {
        setErreur(donnees.message ?? 'Mot de passe incorrect.');
        return;
      }
      setOuvert(true);
      setMotDePasse('');
      setNote('Espace Exports déverrouillé tant que cette page reste ouverte.');
    } catch {
      setErreur('Le réseau n’a pas répondu.');
    } finally {
      setEnCours(null);
    }
  }

  async function rafraichirJournal() {
    const donnees = await appeler({ action: 'journal' });
    if (donnees.journal) setJournal(donnees.journal);
  }

  async function exporter(kind: string) {
    setErreur(null);
    setNote(null);
    setEnCours(`export-${kind}`);
    const donnees = await appeler({ action: 'csv', kind });
    setEnCours(null);
    if (!donnees.ok || !donnees.contenu) {
      setErreur(donnees.message ?? 'Export refusé.');
      return;
    }
    const blob = new Blob([donnees.contenu], { type: 'text/csv;charset=utf-8' });
    const lien = document.createElement('a');
    lien.href = URL.createObjectURL(blob);
    lien.download = donnees.nom ?? 'davar-export.csv';
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    URL.revokeObjectURL(lien.href);
    setNote(donnees.message ?? 'Export prêt.');
    await rafraichirJournal();
  }

  async function chargerFactures() {
    setErreur(null);
    setNote(null);
    setEnCours('factures');
    const donnees = await appeler({ action: 'factures' });
    setEnCours(null);
    if (!donnees.ok || !donnees.factures) {
      setErreur(donnees.message ?? 'Factures indisponibles.');
      return;
    }
    setFactures(donnees.factures);
    await rafraichirJournal();
    setNote(donnees.message ?? null);
  }

  async function ouvrirFacture(saleId: string) {
    setEnCours(`facture-${saleId}`);
    const donnees = await appeler({ action: 'facture', saleId });
    setEnCours(null);
    if (!donnees.ok || !donnees.texte) {
      setErreur(donnees.message ?? 'Facture introuvable.');
      return;
    }
    setFactureTexte(donnees.texte);
  }

  if (!ouvert) {
    return (
      <div className="card card-pad exports-entry-card">
        <div className="exports-entry-icon" aria-hidden="true"><Icon nom="lock" taille={18} /></div>
        <div className="eyebrow mb8">Accès protégé</div>
        <h2 className="mb8">Déverrouiller les exports</h2>
        <p className="small muted mb16">
          Confirmez votre mot de passe Super Admin avant d’entrer. Une fois validé, l’ensemble de la page reste ouvert
          tant que vous restez sur cette page : aucun bouton ne vous le redemandera. En la quittant, l’accès est révoqué.
        </p>
        <form className="exports-entry-form" onSubmit={(evenement) => { evenement.preventDefault(); void ouvrir(); }}>
          <label className="field">
            <span>Mot de passe du propriétaire</span>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              placeholder="Votre mot de passe"
              value={motDePasse}
              onChange={(evenement) => setMotDePasse(evenement.target.value)}
              autoFocus
            />
          </label>
          <button className="btn btn-primary" type="submit" disabled={enCours === 'ouvrir' || motDePasse.trim().length === 0}>
            {enCours === 'ouvrir' ? 'Vérification…' : 'Entrer dans les exports'}
          </button>
        </form>
        {erreur && <p className="small exports-entry-error" role="alert">{erreur}</p>}
      </div>
    );
  }

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="exports-unlocked-bar" role="status">
        <Icon nom="checkCircle" taille={15} />
        <span><b>Exports déverrouillés.</b> Votre validation reste active tant que cette page est ouverte.</span>
        {note && <span className="xs">{note}</span>}
      </div>

      <div className="card card-pad">
        <h3 className="mb4">Exporter</h3>
        <p className="small muted mb16">Un fichier CSV s’ouvre dans Excel ou Google Sheets, accents compris.</p>
        <div className="col" style={{ gap: 8 }}>
          {TYPES.map((type) => (
            <div key={type.cle} className="row between" style={{ gap: 10, flexWrap: 'wrap', borderBottom: '1px solid var(--line)', paddingBottom: 8 }}>
              <span className="small">
                <b>{type.libelle}</b>
                <span className="xs faint" style={{ display: 'block' }}>{type.detail}</span>
              </span>
              <button className="btn btn-ghost" type="button" disabled={enCours === `export-${type.cle}`} onClick={() => exporter(type.cle)}>
                <Icon nom="download" taille={14} /> {enCours === `export-${type.cle}` ? 'Préparation…' : 'Télécharger'}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="card card-pad">
        <div className="row between mb8" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h3 className="mb4">Factures</h3>
            <p className="small muted">Une facture par vente vérifiée, numérotée sans trou.</p>
          </div>
          <button className="btn btn-primary" type="button" disabled={enCours === 'factures'} onClick={chargerFactures}>
            {enCours === 'factures' ? 'Chargement…' : 'Afficher les factures'}
          </button>
        </div>
        {factures !== null && factures.length === 0 && <p className="small muted mt8">Aucune vente vérifiée pour l’instant.</p>}
        {factures !== null && factures.length > 0 && (
          <div className="col" style={{ gap: 0 }}>
            {factures.map((facture) => (
              <div key={facture.reference} className="row between" style={{ gap: 10, padding: '7px 0', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' }}>
                <span className="small">
                  <b>{facture.numero}</b> <span className="xs faint">{facture.acheteur}</span>
                  <span className="xs faint" style={{ display: 'block' }}>
                    {facture.formation} · {new Date(facture.verifieeLeMs).toLocaleDateString('fr-FR')}
                  </span>
                </span>
                <span className="row" style={{ gap: 8 }}>
                  <span className="badge b-grey">{facture.montant} {facture.devise}</span>
                  <button className="btn btn-ghost" type="button" onClick={() => ouvrirFacture(facture.reference)}>
                    Ouvrir
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {factureTexte && (
        <div className="card card-pad">
          <div className="row between mb8">
            <h3>Facture</h3>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn btn-ghost" type="button" onClick={() => window.print()}>
                Imprimer
              </button>
              <button className="btn btn-ghost" type="button" onClick={() => setFactureTexte(null)}>
                Fermer
              </button>
            </div>
          </div>
          <pre className="small" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0 }}>{factureTexte}</pre>
        </div>
      )}

      <div className="card card-pad">
        <h3 className="mb8">Journal des exports</h3>
        {journal.length === 0 ? (
          <p className="small muted">Aucun export n’a encore été fait depuis cette plateforme.</p>
        ) : (
          journal.map((ligne, index) => (
            <div key={`${ligne.atMs}-${index}`} className="row between small" style={{ padding: '5px 0', borderBottom: '1px solid var(--line)' }}>
              <span>{ligne.kind}</span>
              <span className="xs muted">
                {ligne.rows} ligne(s) · {new Date(ligne.atMs).toLocaleString('fr-FR')}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

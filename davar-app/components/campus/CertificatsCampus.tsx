'use client';

import { useState } from 'react';
import { DemandeCertificat, type FormationCertificat } from './DemandeCertificat';
import { Icon } from './Icon';

type Certificat = {
  id: string;
  code: string;
  holderName: string;
  formationTitle: string;
  issuedAtMs: number;
  status: string;
};

type Demande = {
  id: string;
  formation: string;
  statut: string;
  motif: string | null;
  atMs: number;
};

function dateLisible(atMs: number): string {
  return new Date(atMs).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function statutDemande(statut: string): { label: string; classe: string; icone: 'clock' | 'checkCircle' | 'x' } {
  if (statut === 'approved') return { label: 'approuvée', classe: 'b-green', icone: 'checkCircle' };
  if (statut === 'refused') return { label: 'refusée', classe: 'b-red', icone: 'x' };
  if (statut === 'cancelled') return { label: 'annulée', classe: 'b-grey', icone: 'x' };
  return { label: 'en attente', classe: 'b-gold', icone: 'clock' };
}

/** Page certificats : cartes, onglets, demandes et états restent au même endroit. */
export function CertificatsCampus({
  certificats,
  demandes,
  formations,
}: {
  certificats: Certificat[];
  demandes: Demande[];
  formations: FormationCertificat[];
}) {
  const [onglet, setOnglet] = useState<'certificats' | 'demandes'>('certificats');
  const [demandeOuverte, setDemandeOuverte] = useState(false);
  const [demandesLocales, setDemandesLocales] = useState(demandes);
  const [message, setMessage] = useState<string | null>(null);

  function apresDemande(formationId: string, requestId?: string) {
    const formation = formations.find((item) => item.id === formationId);
    if (!formation || demandesLocales.some((demande) => demande.formation === formation.titre && demande.statut === 'pending')) return;
    setDemandesLocales((actuelles) => [
      {
        id: requestId ?? `local-${formationId}`,
        formation: formation.titre,
        statut: 'pending',
        motif: null,
        atMs: Date.now(),
      },
      ...actuelles,
    ]);
    setOnglet('demandes');
    setDemandeOuverte(false);
  }

  async function annuler(demande: Demande) {
    if (demande.statut !== 'pending') return;
    setMessage(null);
    try {
      const reponse = await fetch('/api/campus/certificat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'annuler', requestId: demande.id }),
      });
      const donnees = (await reponse.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!donnees.ok) {
        setMessage(donnees.message ?? 'Cette demande ne peut plus être annulée.');
        return;
      }
      setDemandesLocales((actuelles) => actuelles.map((element) => element.id === demande.id ? { ...element, statut: 'cancelled', motif: 'Annulée par vous.' } : element));
      setMessage(donnees.message ?? 'Demande annulée.');
    } catch {
      setMessage('Le réseau n’a pas répondu.');
    }
  }

  return (
    <>
      <div className="page-head certificats-page-head">
        <div>
          <h1>Mes certificats</h1>
          <p>Retrouvez vos validations officielles et suivez vos demandes au même endroit.</p>
        </div>
        <button className="btn btn-primary" type="button" onClick={() => setDemandeOuverte((etat) => !etat)}>
          <Icon nom="plus" taille={15} /> Nouvelle demande
        </button>
      </div>

      <div className="cert-tabs" role="tablist" aria-label="Certificats et demandes">
        <button type="button" role="tab" aria-selected={onglet === 'certificats'} className={onglet === 'certificats' ? 'selected' : ''} onClick={() => setOnglet('certificats')}>
          Mes certificats <span>{certificats.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={onglet === 'demandes'} className={onglet === 'demandes' ? 'selected' : ''} onClick={() => setOnglet('demandes')}>
          Mes demandes <span>{demandesLocales.length}</span>
        </button>
      </div>

      {demandeOuverte && (
        <div className="mb16">
          <DemandeCertificat
            formations={formations}
            activeId={formations.find((formation) => formation.active)?.id ?? null}
            onSubmitted={apresDemande}
          />
        </div>
      )}

      {message && <p className="small profile-message-ok mb12" role="status">{message}</p>}

      {onglet === 'certificats' ? (
        certificats.length > 0 ? (
          <div className="certificats-list">
            {certificats.map((certificat) => (
              <article className="card certificate-card" key={certificat.id}>
                <div className="certificate-visual" aria-hidden="true">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logo-structure.png" alt="" />
                  <span className="certificate-seal"><Icon nom="award" taille={20} /></span>
                </div>
                <div className="certificate-card-body">
                  <div className="row between" style={{ gap: 8 }}>
                    <span className={`badge ${certificat.status === 'active' ? 'b-green' : 'b-red'}`}>
                      <Icon nom="checkCircle" taille={12} /> {certificat.status === 'active' ? 'valide' : 'révoqué'}
                    </span>
                    <span className="xs faint">{dateLisible(certificat.issuedAtMs)}</span>
                  </div>
                  <h2>{certificat.formationTitle}</h2>
                  <p className="small muted">Délivré à {certificat.holderName}</p>
                  <div className="certificate-code">
                    <span>Code de vérification</span>
                    <b>{certificat.code}</b>
                  </div>
                  <a className="btn btn-ghost btn-sm certificate-verify" href={`/verification?code=${encodeURIComponent(certificat.code)}`} target="_blank" rel="noreferrer">
                    <Icon nom="external" taille={14} /> Vérifier publiquement
                  </a>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="card card-pad certificates-empty">
            <span className="resource-empty-icon"><Icon nom="award" taille={25} /></span>
            <h2>Vos certificats apparaîtront ici.</h2>
            <p className="small muted mt8">Terminez une formation, puis envoyez une demande à la direction.</p>
          </div>
        )
      ) : (
        demandesLocales.length > 0 ? (
          <div className="cert-demandes-list">
            {demandesLocales.map((demande) => {
              const statut = statutDemande(demande.statut);
              return (
                <article className="card certificate-request-row" key={demande.id}>
                  <div className="certificate-request-main">
                    <div className="eyebrow">Demande de certificat</div>
                    <h2>{demande.formation}</h2>
                    <p className="xs muted">Envoyée le {dateLisible(demande.atMs)}</p>
                    {demande.motif && demande.statut !== 'cancelled' && <p className="small muted mt8">Motif : {demande.motif}</p>}
                  </div>
                  <div className="certificate-request-side">
                    <span className={`badge ${statut.classe}`}><Icon nom={statut.icone} taille={12} /> {statut.label}</span>
                    {demande.statut === 'pending' && (
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => void annuler(demande)}>
                        Annuler
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="card card-pad certificates-empty">
            <span className="resource-empty-icon"><Icon nom="clock" taille={25} /></span>
            <h2>Vous n’avez aucune demande en cours.</h2>
            <p className="small muted mt8">Le bouton « Nouvelle demande » reste disponible dès qu’une formation est terminée.</p>
          </div>
        )
      )}
    </>
  );
}

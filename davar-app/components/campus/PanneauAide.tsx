'use client';

import { useState } from 'react';
import { Icon } from './Icon';

export type Contacts = { whatsapp: string; telephone: string; courriel: string };
export type AideDepart = 'contacts' | 'discussion' | 'report';

/** Les formats acceptés en pièce jointe : une capture, un document, rien d'autre. */
const FORMATS = 'image/png,image/jpeg,image/webp,application/pdf';
const TAILLE_MAXIMALE = 5 * 1024 * 1024;

function hrefTelephone(telephone: string): string {
  return `tel:${telephone.replace(/[^0-9+]/g, '')}`;
}

/**
 * LES MOYENS DE CONTACT RÉELS — un seul panneau pour les paramètres et le
 * bouton flottant. Une discussion ou un signalement crée une vraie conversation
 * support côté serveur ; WhatsApp et l'appel quittent réellement le navigateur
 * par leurs protocoles respectifs.
 */
export function PanneauAide({
  contacts,
  onFermer,
  depart = 'contacts',
}: {
  contacts: Contacts;
  onFermer: () => void;
  depart?: AideDepart;
}) {
  const [mode, setMode] = useState<AideDepart>(depart === 'contacts' ? 'contacts' : depart);
  const [message, setMessage] = useState('');
  const [fichier, setFichier] = useState<File | null>(null);
  const [etat, setEtat] = useState<'repos' | 'envoi' | 'depot'>('repos');
  const [retour, setRetour] = useState<string | null>(null);

  async function envoyer() {
    setEtat('envoi');
    setRetour(null);
    let cle: string | null = null;
    try {
      if (fichier) {
        setEtat('depot');
        const demande = await fetch('/api/campus/support', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'depot', fileName: fichier.name }),
        });
        const adresse = (await demande.json().catch(() => ({}))) as {
          ok?: boolean;
          url?: string;
          cle?: string;
          message?: string;
        };
        if (!adresse.ok || !adresse.url || !adresse.cle) {
          setRetour(adresse.message ?? 'La pièce jointe n’a pas pu être préparée.');
          setEtat('repos');
          return;
        }
        const depot = await fetch(adresse.url, {
          method: 'PUT',
          body: fichier,
          headers: { 'content-type': fichier.type || 'application/octet-stream' },
        });
        if (!depot.ok) {
          setRetour('La pièce jointe n’est pas partie. Réessayez, ou envoyez votre message sans pièce.');
          setEtat('repos');
          return;
        }
        cle = adresse.cle;
      }

      const reponse = await fetch('/api/campus/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'envoyer', body: message, fileKey: cle, fileName: fichier?.name ?? null }),
      });
      const donnees = (await reponse.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (donnees.ok) {
        setRetour(
          mode === 'report'
            ? 'Report transmis. L’équipe va examiner votre signalement sous 48 h au plus.'
            : mode === 'discussion'
              ? 'Discussion directe ouverte avec le support. L’équipe vous répond sous 48 h maximum.'
              : donnees.message ?? 'Votre message est transmis à l’équipe.'
        );
        setMessage('');
        setFichier(null);
        setEtat('repos');
        return;
      }
      setRetour(donnees.message ?? 'Votre message n’est pas parti.');
    } catch {
      setRetour('Le réseau n’a pas répondu.');
    }
    setEtat('repos');
  }

  const enModeMessage = mode !== 'contacts';
  const titre = mode === 'report' ? 'Signaler un problème' : mode === 'discussion' ? 'Discussion en direct' : 'Besoin d’aide ?';
  const description =
    mode === 'report'
      ? 'Décrivez le problème : le signalement est transmis à l’équipe.'
      : mode === 'discussion'
        ? 'Vous échangez directement avec le support. Réponse sous 48 h maximum.'
        : 'Choisissez un canal réel. Nous répondons sous 48 h maximum.';

  return (
    <>
      <div className="sup-pop-back" onClick={onFermer} />
      <div className="sup-pop" role="dialog" aria-modal="true" aria-label={titre}>
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div>
            <b>{titre}</b>
            <span className="xs muted">{description}</span>
          </div>
          <button className="icon-btn" onClick={onFermer} aria-label="Fermer">
            <Icon nom="x" taille={16} />
          </button>
        </div>

        {!enModeMessage ? (
          <div className="col" style={{ gap: 9, marginTop: 12 }}>
            <button className="sp-btn" type="button" onClick={() => { setMode('discussion'); setRetour(null); }} data-support-action="discussion">
              <span className="ic">
                <Icon nom="message" taille={15} />
              </span>
              <span className="wrap">
                <span className="lb">Discussion en direct</span>
                <small>Discussion directe avec le support · réponse sous 48 h maximum.</small>
              </span>
            </button>
            <a className="sp-btn" href={contacts.whatsapp} target="_blank" rel="noopener noreferrer" data-support-action="whatsapp">
              <span className="ic">
                <Icon nom="whatsapp" taille={15} />
              </span>
              <span className="wrap">
                <span className="lb">WhatsApp</span>
                <small>Réponse rapide sur WhatsApp.</small>
              </span>
            </a>
            <a className="sp-btn" href={hrefTelephone(contacts.telephone)} data-support-action="appel">
              <span className="ic">
                <Icon nom="phone" taille={15} />
              </span>
              <span className="wrap">
                <span className="lb">Appeler</span>
                <small>Lance depuis votre Téléphone</small>
              </span>
            </a>
            <a className="sp-btn" href={`mailto:${contacts.courriel}`} data-support-action="email">
              <span className="ic">
                <Icon nom="mail" taille={15} />
              </span>
              <span className="wrap">
                <span className="lb">Écrire un mail au support</span>
                <small>{contacts.courriel}</small>
              </span>
            </a>
            <button className="sp-btn" type="button" onClick={() => { setMode('report'); setRetour(null); }} data-support-action="report">
              <span className="ic">
                <Icon nom="edit" taille={15} />
              </span>
              <span className="wrap">
                <span className="lb">Report</span>
                <small>Signale un problème avec une capture si besoin.</small>
              </span>
            </button>
          </div>
        ) : (
          <div className="col" style={{ gap: 8, marginTop: 12 }}>
            <label className="xs muted" htmlFor="support-message">
              {mode === 'report' ? 'Votre signalement' : 'Votre message au support'}
            </label>
            <textarea
              id="support-message"
              className="inp sp-inp"
              rows={4}
              value={message}
              onChange={(evenement) => setMessage(evenement.target.value)}
              placeholder={mode === 'report' ? 'Que s’est-il passé ?' : 'Écrivez votre message au support…'}
              aria-describedby="support-message-help"
            />
            <span id="support-message-help" className="xs muted">
              10 caractères minimum. Votre message sera conservé dans la conversation support de votre compte.
            </span>
            <label className="row xs" style={{ gap: 8, flexWrap: 'wrap' }}>
              <input
                type="file"
                accept={FORMATS}
                onChange={(evenement) => {
                  const choix = evenement.target.files?.[0] ?? null;
                  if (choix && choix.size > TAILLE_MAXIMALE) {
                    setRetour('Votre fichier dépasse 5 Mo. Recadrez votre capture, puis réessayez.');
                    evenement.target.value = '';
                    return;
                  }
                  setRetour(null);
                  setFichier(choix);
                }}
              />
              <span className="muted">Capture (PNG, JPEG, WebP) ou PDF — 5 Mo au plus.</span>
            </label>
            {fichier && (
              <span className="xs">
                <Icon nom="paperclip" taille={12} /> {fichier.name}
              </span>
            )}
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button
                className="btn btn-primary"
                disabled={etat !== 'repos' || message.trim().length < 10}
                onClick={() => void envoyer()}
                data-support-action={mode === 'report' ? 'report-submit' : 'discussion-submit'}
              >
                <Icon nom="send" taille={14} /> {etat === 'depot' ? 'Envoi de la pièce…' : etat === 'envoi' ? 'Transmission…' : 'Envoyer'}
              </button>
              <button className="btn" type="button" onClick={() => { setMode('contacts'); setRetour(null); }}>
                Retour aux canaux
              </button>
            </div>
          </div>
        )}

        {retour && <p className="xs muted mt8" role="status" aria-live="polite">{retour}</p>}
      </div>
    </>
  );
}

/** Un bouton qui ouvre le panneau d’aide avec le parcours demandé. */
export function BoutonAide({
  contacts,
  libelle,
  icone,
  style,
  depart = 'contacts',
}: {
  contacts: Contacts;
  libelle: string;
  icone: 'message' | 'mail';
  style?: React.CSSProperties;
  depart?: Exclude<AideDepart, 'contacts'> | AideDepart;
}) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button
        className="btn"
        style={{ width: '100%', marginBottom: 8, ...style }}
        onClick={() => setOuvert(true)}
        data-support-action={depart}
      >
        <Icon nom={icone} taille={16} /> {libelle}
      </button>
      {ouvert && <PanneauAide contacts={contacts} depart={depart} onFermer={() => setOuvert(false)} />}
    </>
  );
}

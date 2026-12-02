'use client';

import { useEffect, useState } from 'react';
import { Icon } from './Icon';

export type Contacts = { whatsapp: string; telephone: string; courriel: string };
export type AideDepart = 'contacts' | 'discussion' | 'report';
type ModeAide = AideDepart | 'unavailable';

type SupportMessage = {
  id: string;
  auteur: 'student' | 'support' | 'sys';
  texte: string;
  atMs: number;
  fileName?: string | null;
};

type SupportStatus = {
  ok?: boolean;
  disponible?: boolean;
  conversationId?: string | null;
  messages?: SupportMessage[];
};

/** Les formats acceptés en pièce jointe : une capture, un document, rien d'autre. */
const FORMATS = 'image/png,image/jpeg,image/webp,application/pdf';
const TAILLE_MAXIMALE = 5 * 1024 * 1024;

function hrefTelephone(telephone: string): string {
  return `tel:${telephone.replace(/[^0-9+]/g, '')}`;
}

/**
 * LES MOYENS DE CONTACT RÉELS — un seul panneau pour les paramètres et le
 * bouton flottant. La discussion directe est un fil support en temps réel :
 * le panneau le rafraîchit sans changer de page afin que la réponse de l'équipe
 * apparaisse ici même. L'e-mail et le report restent les canaux à réponse sous
 * 48 h maximum.
 */
export function PanneauAide({
  contacts,
  onFermer,
  depart = 'contacts',
  discussionLibelle = 'Discussion en direct',
}: {
  contacts: Contacts;
  onFermer: () => void;
  depart?: AideDepart;
  /** Libellé éventuellement plus explicite quand le panneau est ouvert depuis le lecteur. */
  discussionLibelle?: string;
}) {
  const [mode, setMode] = useState<ModeAide>(depart === 'contacts' ? 'contacts' : depart);
  const [message, setMessage] = useState('');
  const [fichier, setFichier] = useState<File | null>(null);
  const [etat, setEtat] = useState<'repos' | 'envoi' | 'depot'>('repos');
  const [retour, setRetour] = useState<string | null>(null);
  const [supportEstDisponible, setSupportEstDisponible] = useState<boolean | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [verificationEnCours, setVerificationEnCours] = useState(false);

  async function actualiserSupport(): Promise<SupportStatus | null> {
    try {
      const reponse = await fetch('/api/campus/support', { cache: 'no-store' });
      const donnees = (await reponse.json().catch(() => ({}))) as SupportStatus;
      if (!reponse.ok || typeof donnees.disponible !== 'boolean') return null;
      setSupportEstDisponible(donnees.disponible);
      setMessages(Array.isArray(donnees.messages) ? donnees.messages : []);
      return donnees;
    } catch {
      return null;
    }
  }

  async function ouvrirDiscussion() {
    setRetour(null);
    setVerificationEnCours(true);
    const donnees = await actualiserSupport();
    setVerificationEnCours(false);
    if (!donnees) {
      setRetour('La disponibilité du support n’a pas pu être vérifiée. Réessayez dans un instant.');
      return;
    }
    if (!donnees.disponible) {
      setMode('unavailable');
      return;
    }
    setMode('discussion');
  }

  useEffect(() => {
    if (depart === 'discussion') void ouvrirDiscussion();
    else void actualiserSupport();
    // Le panneau est créé pour un canal donné ; le parcours ne change pas de
    // départ pendant son existence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depart]);

  /**
   * Une réponse du support est visible sans rechargement de page. Le serveur
   * refuse aussi l'envoi si le dernier membre Support vient d'être retiré :
   * le polling peut donc basculer proprement vers l'état indisponible.
   */
  useEffect(() => {
    if (mode !== 'discussion') return undefined;
    let actif = true;
    const rafraichir = async () => {
      const donnees = await actualiserSupport();
      if (!actif || !donnees) return;
      if (!donnees.disponible) {
        setMode('unavailable');
        setRetour('Discussion en direct indisponible. Aucun conseiller support n’est disponible pour le moment. Écrivez-nous : réponse garantie sous 48 h maximum.');
      }
    };
    void rafraichir();
    const intervalle = window.setInterval(() => void rafraichir(), 2500);
    return () => {
      actif = false;
      window.clearInterval(intervalle);
    };
    // `actualiserSupport` est volontairement lue depuis le panneau courant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  async function envoyer() {
    if (mode !== 'discussion' && mode !== 'report') return;
    setEtat('envoi');
    setRetour(null);

    // Vérification juste avant le dépôt : ne pas préparer une pièce jointe pour
    // une discussion qui vient de devenir indisponible.
    if (mode === 'discussion') {
      const disponibilite = await actualiserSupport();
      if (!disponibilite) {
        setRetour('La disponibilité du support n’a pas pu être vérifiée. Réessayez dans un instant.');
        setEtat('repos');
        return;
      }
      if (!disponibilite.disponible) {
        setMode('unavailable');
        setEtat('repos');
        return;
      }
    }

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
        body: JSON.stringify({
          action: 'envoyer',
          mode,
          body: message,
          fileKey: cle,
          fileName: fichier?.name ?? null,
        }),
      });
      const donnees = (await reponse.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        messageId?: string;
        atMs?: number;
      };
      if (donnees.error === 'support_indisponible') {
        setSupportEstDisponible(false);
        setMode('unavailable');
        setEtat('repos');
        return;
      }
      if (donnees.ok) {
        if (mode === 'discussion' && donnees.messageId) {
          setMessages((anciens) => [
            ...anciens,
            {
              id: donnees.messageId as string,
              auteur: 'student',
              texte: message.trim(),
              atMs: donnees.atMs ?? Date.now(),
              fileName: fichier?.name ?? null,
            },
          ]);
          setRetour(donnees.message ?? 'Message transmis dans la discussion en temps réel. L’équipe vous répond ici même.');
        } else {
          setRetour(donnees.message ?? 'Report transmis. L’équipe vous répond sous 48 h maximum.');
        }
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

  const enModeMessage = mode === 'discussion' || mode === 'report';
  const titre =
    mode === 'unavailable'
      ? 'Besoin d’aide ?'
      : mode === 'report'
        ? 'Signaler un problème'
        : mode === 'discussion'
          ? discussionLibelle
          : 'Besoin d’aide ?';
  const description =
    mode === 'unavailable'
      ? 'La discussion en direct est momentanément indisponible : laissez-nous un message.'
      : mode === 'report'
        ? 'Décrivez le problème : l’équipe est notifiée immédiatement. Réponse sous 48 h maximum.'
        : mode === 'discussion'
          ? 'Échangez en temps réel avec le support.'
          : 'Discussion directe en temps réel ; e-mails et reports : réponse sous 48 h maximum.';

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

        {mode === 'contacts' ? (
          <div className="col" style={{ gap: 9, marginTop: 12 }}>
            <button className="sp-btn" type="button" onClick={() => void ouvrirDiscussion()} disabled={verificationEnCours} data-support-action="discussion">
              <span className="ic">
                <Icon nom="message" taille={15} />
              </span>
              <span className="wrap">
                <span className="lb">{discussionLibelle}</span>
                <small>
                  {verificationEnCours
                    ? 'Vérification de la disponibilité…'
                    : supportEstDisponible === false
                      ? 'Indisponible pour l’instant'
                      : 'L’équipe vous répond ici même, en temps réel.'}
                </small>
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
                <span className="lb">Envoyer un e-mail au support</span>
                <small>Réponse sous 48 h maximum.</small>
              </span>
            </a>
            <button className="sp-btn" type="button" onClick={() => { setMode('report'); setRetour(null); }} data-support-action="report">
              <span className="ic">
                <Icon nom="edit" taille={15} />
              </span>
              <span className="wrap">
                <span className="lb">Report</span>
                <small>Écrivez-nous, on s’occupe du reste.</small>
              </span>
            </button>
          </div>
        ) : mode === 'unavailable' ? (
          <div className="col" style={{ gap: 9, marginTop: 12 }}>
            <div className="banner info" style={{ textAlign: 'left', margin: 0 }}>
              <Icon nom="headset" taille={15} />
              <span className="small">
                <b>Discussion en direct indisponible.</b> Aucun conseiller support n’est disponible pour le moment. Écrivez-nous : réponse garantie sous 48 h maximum.
              </span>
            </div>
            <a className="sp-btn" href={`mailto:${contacts.courriel}`} data-support-action="email">
              <span className="ic"><Icon nom="mail" taille={15} /></span>
              <span className="wrap"><span className="lb">Envoyer un e-mail au support</span><small>Réponse sous 48 h maximum.</small></span>
            </a>
            <button className="sp-btn" type="button" onClick={() => { setMode('report'); setRetour(null); }} data-support-action="report">
              <span className="ic"><Icon nom="edit" taille={15} /></span>
              <span className="wrap"><span className="lb">Report</span><small>Écrivez-nous, on s’occupe du reste.</small></span>
            </button>
            <button className="sp-btn" type="button" onClick={() => { setMode('contacts'); setRetour(null); }}>
              <span className="ic"><Icon nom="chevL" taille={15} /></span>
              <span className="wrap"><span className="lb">Retour</span><small>Revenir aux canaux d’aide.</small></span>
            </button>
          </div>
        ) : enModeMessage ? (
          <div className="col" style={{ gap: 8, marginTop: 12 }}>
            {mode === 'discussion' && supportEstDisponible === null ? (
              <div className="banner info" role="status">
                <Icon nom="clock" taille={14} />
                <span>Vérification de la disponibilité du support…</span>
              </div>
            ) : (
              <>
                {mode === 'discussion' && (
                  <div className="chat-msgs" style={{ maxHeight: 220, minHeight: 92, padding: '12px 10px' }} aria-live="polite">
                    {messages.length === 0 ? (
                      <div className="empty small">Écrivez votre message : l’équipe vous répond ici même.</div>
                    ) : (
                      messages.map((element) => (
                        <div key={element.id} className={`msg ${element.auteur === 'student' ? 'me' : element.auteur === 'support' ? 'coach' : 'sys'}`}>
                          {element.auteur !== 'sys' && <span className="who">{element.auteur === 'student' ? 'Vous' : 'Support'}</span>}
                          <span className="bubble">{element.texte}{element.fileName ? ` · ${element.fileName}` : ''}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
                <label className="xs muted" htmlFor="support-message">
                  {mode === 'report' ? 'Votre signalement' : 'Votre message au support'}
                </label>
                <textarea
                  id="support-message"
                  className="inp sp-inp"
                  rows={mode === 'discussion' ? 3 : 4}
                  value={message}
                  onChange={(evenement) => setMessage(evenement.target.value)}
                  placeholder={mode === 'report' ? 'Que s’est-il passé ?' : 'Écrivez votre message au support…'}
                  aria-describedby="support-message-help"
                />
                <span id="support-message-help" className="xs muted">
                  {mode === 'discussion'
                    ? 'La réponse du support apparaîtra ici en temps réel.'
                    : '10 caractères minimum. Votre signalement recevra une réponse sous 48 h maximum.'}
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
                    disabled={etat !== 'repos' || message.trim().length < 10 || (mode === 'discussion' && supportEstDisponible !== true)}
                    onClick={() => void envoyer()}
                    data-support-action={mode === 'report' ? 'report-submit' : 'discussion-submit'}
                  >
                    <Icon nom="send" taille={14} /> {etat === 'depot' ? 'Envoi de la pièce…' : etat === 'envoi' ? 'Transmission…' : 'Envoyer'}
                  </button>
                  <button className="btn" type="button" onClick={() => { setMode('contacts'); setRetour(null); }}>
                    Retour aux canaux
                  </button>
                </div>
              </>
            )}
          </div>
        ) : null}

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
  discussionLibelle,
}: {
  contacts: Contacts;
  libelle: string;
  icone: 'message' | 'mail';
  style?: React.CSSProperties;
  depart?: Exclude<AideDepart, 'contacts'> | AideDepart;
  discussionLibelle?: string;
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
      {ouvert && <PanneauAide contacts={contacts} depart={depart} discussionLibelle={discussionLibelle} onFermer={() => setOuvert(false)} />}
    </>
  );
}

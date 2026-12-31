'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon } from './Icon';
import { BoutonAide, type Contacts } from './PanneauAide';

/** Les préférences et la sécurité vivent dans Paramètres ; Profil reste personnel. */
export type PreferencesProfil = {
  notifications: boolean;
  echelle: number;
  photoCle: string | null;
};

function messageErreur(erreur?: string): string {
  switch (erreur) {
    case 'nom_invalide':
      return 'Le nom doit faire entre 2 et 21 caractères.';
    case 'unavailable':
      return 'Impossible pour le moment : réessayez dans un instant.';
    default:
      return 'Enregistrement impossible.';
  }
}

export function ProfilReglages({
  nomInitial,
  email,
  membreDepuis,
  photoUrl,
  depotsPossibles,
  contacts,
  nomSurCertificat = false,
  assistanceAutorisee = true,
}: {
  nomInitial: string;
  email: string;
  membreDepuis: string;
  photoUrl: string | null;
  depotsPossibles: boolean;
  contacts: Contacts;
  nomSurCertificat?: boolean;
  assistanceAutorisee?: boolean;
}) {
  const [nom, setNom] = useState(nomInitial);
  const [photo, setPhoto] = useState(photoUrl);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [message, setMessage] = useState<{ texte: string; ok: boolean } | null>(null);

  const initiale = (nom.trim()[0] ?? '?').toUpperCase();

  async function appeler(corps: Record<string, unknown>): Promise<{ ok?: boolean; message?: string; erreur?: string }> {
    try {
      const reponse = await fetch('/api/campus/profil', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corps),
      });
      return (await reponse.json().catch(() => ({}))) as { ok?: boolean; message?: string; erreur?: string };
    } catch {
      return { ok: false, erreur: 'unavailable' };
    }
  }

  function annoncer(texte: string, ok: boolean) {
    setMessage({ texte, ok });
    window.setTimeout(() => setMessage(null), 4000);
  }

  async function enregistrerNom() {
    setEnCours('nom');
    const reponse = await appeler({ action: 'nom', nom });
    setEnCours(null);
    if (reponse.ok) {
      setNom(nom.trim().replace(/\s+/g, ' '));
      annoncer(reponse.message ?? 'Nom enregistré.', true);
    } else {
      annoncer(reponse.message ?? messageErreur(reponse.erreur), false);
    }
  }

  async function deposerPhoto(fichier: File) {
    if (!fichier.type.startsWith('image/')) {
      annoncer('Choisissez une image JPG, PNG ou WebP.', false);
      return;
    }
    if (fichier.size > 10 * 1024 * 1024) {
      annoncer('La photo doit peser moins de 10 Mo.', false);
      return;
    }
    setEnCours('photo');
    const extension = (fichier.name.split('.').pop() ?? 'jpg').toLowerCase();
    const signature = (await appeler({ action: 'photo_depot', extension, octets: fichier.size })) as {
      ok?: boolean; url?: string; cle?: string; message?: string; erreur?: string;
    };
    if (!signature.ok || !signature.url || !signature.cle) {
      setEnCours(null);
      annoncer(signature.message ?? messageErreur(signature.erreur), false);
      return;
    }
    try {
      const envoi = await fetch(signature.url, {
        method: 'PUT',
        body: fichier,
        headers: { 'content-type': fichier.type || 'application/octet-stream' },
      });
      if (!envoi.ok) throw new Error('envoi refusé');
    } catch {
      setEnCours(null);
      annoncer('L’envoi de la photo a échoué : réessayez dans un instant.', false);
      return;
    }
    const confirmation = await appeler({ action: 'photo', cle: signature.cle });
    setEnCours(null);
    if (!confirmation.ok) {
      annoncer(confirmation.message ?? messageErreur(confirmation.erreur), false);
      return;
    }
    setPhoto(signature.cle.startsWith('http') ? signature.cle : URL.createObjectURL(fichier));
    annoncer(confirmation.message ?? 'Photo enregistrée.', true);
  }

  return (
    <div className="profile-page-content">
      {message && <p className={`small mb16 ${message.ok ? 'profile-message-ok' : 'profile-message-error'}`} role="status" aria-live="polite">{message.texte}</p>}
      <section className="profile-panel profile-personal-panel" aria-labelledby="profil-personnel-titre">
        <div className="profile-personal-heading">
          <div className="row">
            <span className="avatar lg" aria-hidden="true">
              {photo ? <img src={photo} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : initiale}
            </span>
            <div>
              <h2 id="profil-personnel-titre">{nom}</h2>
              <div className="small muted">{email}</div>
              <div className="small faint mt4">Membre depuis {membreDepuis}</div>
            </div>
          </div>
        </div>

        <div className="divider" />
        <div className="profile-personal-fields">
          {depotsPossibles ? (
            <div className="field" id="photo">
              <label htmlFor="pfPhoto">Photo de profil</label>
              <input id="pfPhoto" type="file" accept="image/*" className="inp" onChange={(event) => { const fichier = event.target.files?.[0]; if (fichier) void deposerPhoto(fichier); }} />
              <div className="hint">Format carré de préférence, 10 Mo au plus.</div>
            </div>
          ) : (
            <div className="small faint" id="photo">Votre photo pourra être ajoutée ici prochainement. Vos initiales s’affichent en attendant.</div>
          )}
          <div className="field">
            <label htmlFor="pfNom">
              {nomSurCertificat ? 'Nom complet (ce nom apparaîtra sur vos certificats)' : 'Nom complet'}
            </label>
            <input className="inp" id="pfNom" maxLength={21} value={nom} onChange={(event) => setNom(event.target.value)} />
            <div className="hint">
              {nomSurCertificat ? 'Ce nom est repris tel quel sur vos certificats.' : 'Ce nom est affiché dans votre espace et vos échanges.'}
              {' '}21 caractères au plus.
            </div>
          </div>
          <button className="btn btn-primary" onClick={() => void enregistrerNom()} disabled={enCours === 'nom'}>
            <Icon nom="check" taille={14} /> {enCours === 'nom' ? 'Enregistrement…' : 'Enregistrer le nom'}
          </button>
        </div>

        <div className="divider" />
        <div className="profile-settings-link">
          <div><b>Préférences et sécurité</b><small>Thème, notifications, code secret et appareils se trouvent dans Paramètres.</small></div>
          <Link className="btn btn-sm" href="/campus/parametres">Ouvrir Paramètres <Icon nom="arrowR" taille={13} /></Link>
        </div>

        {assistanceAutorisee && (
          <div className="profile-support-link" aria-labelledby="profil-support-titre">
            <div>
              <b id="profil-support-titre">Support</b>
              <small>Signalez un problème depuis votre profil ; l’équipe vous répondra dans les meilleurs délais.</small>
            </div>
            <BoutonAide
              contacts={contacts}
              libelle="Signaler un problème"
              icone="mail"
              depart="report"
              style={{ width: 'auto', marginBottom: 0 }}
            />
          </div>
        )}
      </section>
    </div>
  );
}

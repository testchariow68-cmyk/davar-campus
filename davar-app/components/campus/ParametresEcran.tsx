'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { deriveClientKey, fetchDerivationParameters } from '@/lib/client/derive';
import { Icon } from './Icon';
import { BoutonAide, type Contacts } from './PanneauAide';
import { abonner, desabonner } from '@/lib/client/push';
import { SecuriteEmpreinte } from './SecuriteEmpreinte';
import { appliquerEchelleAffichage } from './EchelleAffichage';
import { AProposCampus } from './AProposCampus';
import {
  PAYS,
  paysParNom,
  telephoneValidePourPays,
  texteRecherche,
  type Pays,
} from '@/lib/countries';

const ECHELLES = [0.9, 1, 1.1, 1.25];
const MESSAGE_CODE_INDISPONIBLE = 'Nous ne pouvons pas changer votre code pour le moment.';
export type SectionParametres = 'tous' | 'apparence' | 'notifications' | 'securite' | 'coordonnees' | 'assistance';

/**
 * Les réglages sont groupés par thème dans la page Paramètres. Le composant
 * sait aussi masquer les autres groupes pour ses usages internes, mais l’écran
 * public reste un centre de réglages unique.
 */
export function ParametresEcran({
  section,
  contacts,
  email,
  echelleInitiale,
  notificationsInitiales,
  paysInitial,
  telephoneInitial,
  empreinteActive,
  utilisateurId,
  assistanceAutorisee = true,
}: {
  section: SectionParametres;
  contacts: Contacts;
  email: string;
  echelleInitiale: number;
  notificationsInitiales: boolean;
  paysInitial: string;
  telephoneInitial: string;
  empreinteActive: boolean;
  utilisateurId: string;
  assistanceAutorisee?: boolean;
}) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [echelle, setEchelle] = useState(echelleInitiale);
  const [notifications, setNotifications] = useState(notificationsInitiales);
  const [pays, setPays] = useState<Pays | null>(() => paysParNom(paysInitial));
  const [telephone, setTelephone] = useState(telephoneInitial);
  const [telephoneModifie, setTelephoneModifie] = useState(false);
  const [paysOuvert, setPaysOuvert] = useState(false);
  const [recherchePays, setRecherchePays] = useState('');
  const [enregistrement, setEnregistrement] = useState<'pays' | 'telephone' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [canalOuvert, setCanalOuvert] = useState<string | null>(null);
  const [aProposOuvert, setAProposOuvert] = useState(false);
  const [ancienCode, setAncienCode] = useState('');
  const [nouveauCode, setNouveauCode] = useState('');
  const [confirmationCode, setConfirmationCode] = useState('');
  const [codeEnCours, setCodeEnCours] = useState(false);
  const paysRef = useRef<HTMLDivElement | null>(null);
  const recherchePaysRef = useRef<HTMLInputElement | null>(null);
  const montre = (rubrique: Exclude<SectionParametres, 'tous'>) => section === 'tous' || section === rubrique;

  const paysFiltres = useMemo(() => {
    const recherche = texteRecherche(recherchePays.trim());
    if (!recherche) return PAYS;
    return PAYS.filter(
      (element) =>
        texteRecherche(element.nom).includes(recherche) || element.indicatif.includes(recherche)
    );
  }, [recherchePays]);

  const telephoneValide = telephone.trim()
    ? pays
      ? telephoneValidePourPays(pays, telephone)
      : false
    : null;

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  }, []);

  useEffect(() => {
    if (!paysOuvert) return undefined;
    recherchePaysRef.current?.focus();
    function fermerSiExterieur(event: PointerEvent) {
      if (paysRef.current && !paysRef.current.contains(event.target as Node)) setPaysOuvert(false);
    }
    function fermerAvecEchap(event: KeyboardEvent) {
      if (event.key === 'Escape') setPaysOuvert(false);
    }
    document.addEventListener('pointerdown', fermerSiExterieur);
    document.addEventListener('keydown', fermerAvecEchap);
    return () => {
      document.removeEventListener('pointerdown', fermerSiExterieur);
      document.removeEventListener('keydown', fermerAvecEchap);
    };
  }, [paysOuvert]);

  async function appeler(corps: Record<string, unknown>) {
    const reponse = await fetch('/api/campus/profil', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corps),
    });
    const donnees = (await reponse.json().catch(() => ({}))) as { message?: string };
    if (typeof donnees.message === 'string') setMessage(donnees.message);
    return reponse;
  }

  async function choisirPays(selection: Pays) {
    if (enregistrement) return;
    const precedent = pays;
    setPays(selection);
    setPaysOuvert(false);
    setRecherchePays('');
    setEnregistrement('pays');
    try {
      const reponse = await appeler({ action: 'pays', pays: selection.nom });
      if (!reponse.ok) {
        setPays(precedent);
        setMessage('Le pays n’a pas pu être enregistré. Choisissez un pays de la liste puis réessayez.');
        return;
      }
      if (telephone.trim() && !telephoneValidePourPays(selection, telephone)) {
        setMessage(`Pays enregistré : ${selection.nom}. Votre numéro doit respecter le format attendu (${selection.minimum} à ${selection.maximum} chiffres).`);
      } else {
        setMessage(`Pays enregistré : ${selection.nom}.`);
      }
    } catch {
      setPays(precedent);
      setMessage('Le pays n’a pas pu être enregistré. Réessayez.');
    } finally {
      setEnregistrement(null);
    }
  }

  async function enregistrerTelephone() {
    const valeur = telephone.trim();
    if (valeur && !pays) {
      setMessage('Choisissez d’abord un pays pour valider votre numéro.');
      return;
    }
    if (valeur && pays && !telephoneValidePourPays(pays, valeur)) {
      setMessage(`Le numéro ne correspond pas au format de ${pays.nom} (${pays.minimum} à ${pays.maximum} chiffres).`);
      return;
    }
    setEnregistrement('telephone');
    try {
      const reponse = await appeler({ action: 'telephone', telephone: valeur });
      if (reponse.ok) {
        setTelephoneModifie(false);
        setMessage('Téléphone enregistré.');
      } else {
        setMessage('Le téléphone n’a pas pu être enregistré. Vérifiez le format puis réessayez.');
      }
    } catch {
      setMessage('Le téléphone n’a pas pu être enregistré. Réessayez.');
    } finally {
      setEnregistrement(null);
    }
  }

  function basculerPays() {
    setPaysOuvert((ouvert) => {
      if (!ouvert) setRecherchePays('');
      return !ouvert;
    });
  }

  function basculerTheme() {
    const suivant = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = suivant;
    try {
      localStorage.setItem('davar_theme', suivant);
    } catch {
      /* stockage bloqué : le thème reste celui de la session */
    }
    setTheme(suivant);
  }

  async function changerEchelle(valeur: number) {
    setEchelle(valeur);
    appliquerEchelleAffichage(valeur);
    await appeler({ action: 'preference', cle: 'affichage.echelle', valeur: String(valeur) });
  }

  async function basculerNotifications() {
    const suivant = !notifications;
    setNotifications(suivant);
    await appeler({ action: 'preference', cle: 'notifications.actives', valeur: suivant ? '1' : '0' });
    if (suivant) {
      const cle = await clePubliqueDuCampus();
      if (cle) await abonner(cle);
    } else {
      await desabonner();
    }
  }

  async function changerCode() {
    if (!ancienCode.trim() || !nouveauCode.trim() || !confirmationCode.trim()) {
      setMessage('Remplissez les trois champs du code secret.');
      return;
    }
    if (nouveauCode.trim().length < 6) {
      setMessage('Le nouveau code secret doit faire 6 caractères minimum.');
      return;
    }
    if (nouveauCode !== confirmationCode) {
      setMessage('Les deux nouveaux codes ne sont pas identiques : rien n’a été changé.');
      return;
    }
    setCodeEnCours(true);
    try {
      const parametres = await fetchDerivationParameters(email);
      if (!parametres.ok || parametres.parameters.scheme !== 'client-v1') {
        setMessage(MESSAGE_CODE_INDISPONIBLE);
        return;
      }
      const [ancien, nouveau, confirmation] = await Promise.all([
        deriveClientKey(ancienCode, parametres.parameters),
        deriveClientKey(nouveauCode, parametres.parameters),
        deriveClientKey(confirmationCode, parametres.parameters),
      ]);
      const reponse = await fetch('/api/campus/profil', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'code', ancien, nouveau, confirmation }),
      });
      const donnees = (await reponse.json().catch(() => ({}))) as { ok?: boolean; message?: string; erreur?: string; mailEnvoye?: boolean };
      if (!reponse.ok || !donnees.ok) {
        setMessage(donnees.message ?? 'Le code secret n’a pas pu être changé.');
        return;
      }
      setAncienCode('');
      setNouveauCode('');
      setConfirmationCode('');
      setMessage(donnees.mailEnvoye === false ? 'Code changé. L’e-mail de sécurité n’a pas pu partir.' : 'Code secret changé. Un e-mail de sécurité a été envoyé.');
    } catch {
      setMessage(MESSAGE_CODE_INDISPONIBLE);
    } finally {
      setCodeEnCours(false);
    }
  }

  async function clePubliqueDuCampus(): Promise<string | null> {
    const reponse = await fetch('/api/campus/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'cle-publique' }),
    });
    const donnees = (await reponse.json().catch(() => ({}))) as { cle?: string };
    return typeof donnees.cle === 'string' ? donnees.cle : null;
  }

  function messageEtat() {
    return message ? <p className="small settings-status" role="status" aria-live="polite">{message}</p> : null;
  }

  const apparence = montre('apparence') && (
    <section className="settings-group settings-theme settings-theme-apparence" id="parametres-apparence" aria-labelledby="parametres-apparence-titre">
      <div className="settings-group-title" id="parametres-apparence-titre">Apparence</div>
      <div className="settings-row settings-row-spaced">
        <div><b>Mode sombre</b><small>Confort de lecture dans les environnements peu éclairés.</small></div>
        <label className="switch"><input type="checkbox" checked={theme === 'dark'} onChange={basculerTheme} /><i /></label>
      </div>
      <div className="settings-row settings-row-spaced settings-scale-row">
        <div><b>Taille des textes et des icônes</b><small>Réglage conservé sur votre compte et repris sur vos appareils.</small></div>
        <div className="settings-scale-options">
          {ECHELLES.map((valeur) => (
            <button key={valeur} className={`btn btn-sm ${echelle === valeur ? 'btn-primary' : ''}`} aria-pressed={echelle === valeur} onClick={() => void changerEchelle(valeur)}>
              {Math.round(valeur * 100)} %
            </button>
          ))}
        </div>
      </div>
      {messageEtat()}
    </section>
  );

  const notificationsSection = montre('notifications') && (
    <section className="settings-group settings-theme settings-theme-notifications" id="parametres-notifications" aria-labelledby="parametres-notifications-titre">
      <div className="settings-group-title" id="parametres-notifications-titre">Notifications</div>
      <div className="settings-row settings-row-spaced">
        <div><b>Activer les notifications</b><small>Réponses du coach, corrections, certificats et informations du campus.</small></div>
        <label className="switch"><input type="checkbox" checked={notifications} onChange={() => void basculerNotifications()} /><i /></label>
      </div>
      <p className="small faint">Les alertes essentielles liées à la sécurité du compte restent signalées.</p>
      {messageEtat()}
    </section>
  );

  const securite = montre('securite') && (
    <section className="settings-group settings-theme settings-theme-securite" id="parametres-securite" aria-labelledby="parametres-securite-titre">
      <div className="settings-group-title" id="parametres-securite-titre">Sécurité</div>
      <p className="small muted settings-intro">La biométrie est enregistrée sur cet appareil. DAVAR ne reçoit jamais votre empreinte ni votre visage.</p>
      <SecuriteEmpreinte activeInitiale={empreinteActive} utilisateurId={utilisateurId} />
      <div className="settings-subsection">
        <div className="settings-group-title">Code secret</div>
        <p className="small muted settings-intro">Le calcul se fait dans votre navigateur : votre code ne quitte jamais cet appareil.</p>
        <div className="field"><label htmlFor="settings-ancien-code">Code secret actuel</label><input className="inp" id="settings-ancien-code" type="password" autoComplete="current-password" value={ancienCode} onChange={(event) => setAncienCode(event.target.value)} /></div>
        <div className="field"><label htmlFor="settings-nouveau-code">Nouveau code secret</label><input className="inp" id="settings-nouveau-code" type="password" autoComplete="new-password" minLength={6} value={nouveauCode} onChange={(event) => setNouveauCode(event.target.value)} /></div>
        <div className="field"><label htmlFor="settings-confirmation-code">Confirmer le nouveau code</label><input className="inp" id="settings-confirmation-code" type="password" autoComplete="new-password" minLength={6} value={confirmationCode} onChange={(event) => setConfirmationCode(event.target.value)} /></div>
        <button className="btn btn-primary" type="button" onClick={() => void changerCode()} disabled={codeEnCours || !ancienCode || !nouveauCode || !confirmationCode}>
          <Icon nom="lock" taille={14} /> {codeEnCours ? 'Mise à jour…' : 'Changer le code secret'}
        </button>
        {messageEtat()}
      </div>
    </section>
  );

  const coordonnees = montre('coordonnees') && (
    <section className="settings-group settings-theme settings-theme-coordonnees" id="parametres-coordonnees" aria-labelledby="parametres-coordonnees-titre">
      <div className="settings-group-title" id="parametres-coordonnees-titre">Pays et téléphone</div>
      <p className="small muted settings-intro">Ces coordonnées servent aux paiements et aux rappels. Le téléphone reste facultatif.</p>
      <div className="field country-field" ref={paysRef}>
        <label htmlFor="campus-country-button">Pays du compte</label>
        <button id="campus-country-button" type="button" className="inp ctry-btn" onClick={basculerPays} aria-expanded={paysOuvert} aria-controls="campus-country-listbox" aria-haspopup="listbox" disabled={enregistrement !== null}>
          <span className="country-flag" aria-hidden="true">{pays?.drapeau ?? '🌍'}</span>
          <span className="wrap country-selected-name"><b>{(pays?.nom ?? paysInitial) || 'Choisir mon pays'}</b><small>{pays ? `Indicatif ${pays.indicatif || 'international'}` : 'Sélectionnez votre pays'}</small></span>
          <Icon nom="chevD" taille={14} />
        </button>
        {paysOuvert && (
          <div className="ctry-pop country-pop" role="dialog" aria-label="Choisir un pays">
            <div className="country-search"><Icon nom="search" taille={15} /><input ref={recherchePaysRef} className="inp" value={recherchePays} onChange={(event) => setRecherchePays(event.target.value)} placeholder="Rechercher un pays…" autoComplete="off" aria-label="Rechercher un pays" /></div>
            <div className="ctry-list country-list" id="campus-country-listbox" role="listbox" aria-label="Pays disponibles">
              {paysFiltres.length ? paysFiltres.map((element) => (
                <button type="button" className={`ctry-it country-option ${pays?.code === element.code ? 'on' : ''}`} key={element.code} role="option" aria-selected={pays?.code === element.code} onClick={() => void choisirPays(element)} disabled={enregistrement !== null}>
                  <span className="country-option-flag" aria-hidden="true">{element.drapeau}</span><span className="wrap"><b>{element.nom}</b><small>{element.indicatif || 'Indicatif selon votre opérateur'}</small></span>{pays?.code === element.code && <Icon nom="check" taille={15} />}
                </button>
              )) : <div className="xs muted country-empty">Aucun pays trouvé.</div>}
            </div>
          </div>
        )}
      </div>
      <div className="field phone-field">
        <label htmlFor="campus-settings-phone">Numéro de téléphone</label>
        <div className="phone-input-row">
          <input id="campus-settings-phone" className="inp" type="tel" value={telephone} onChange={(event) => { setTelephone(event.target.value); setTelephoneModifie(true); }} placeholder={pays?.indicatif ? `${pays.indicatif} …` : 'Votre numéro'} autoComplete="tel" aria-invalid={telephoneValide === false} aria-describedby="campus-phone-state" />
          <button type="button" className={`btn btn-sm ${telephoneModifie ? 'btn-primary' : ''}`} onClick={() => void enregistrerTelephone()} disabled={enregistrement !== null}>{enregistrement === 'telephone' ? 'Enregistrement…' : 'Enregistrer'}</button>
        </div>
        <div className="small mt8 phone-state" id="campus-phone-state" role="status" aria-live="polite">
          {!telephone.trim() ? <span className="faint">Facultatif — utilisé pour le paiement et les rappels.</span> : telephoneValide === true ? <span className="phone-valid"><Icon nom="check" taille={13} /> Numéro conforme pour {pays?.nom}.</span> : pays ? <span className="phone-invalid"><Icon nom="alert" taille={13} /> Vérifiez le numéro ({pays.minimum} à {pays.maximum} chiffres).</span> : <span className="phone-invalid">Choisissez un pays pour valider ce numéro.</span>}
        </div>
      </div>
      {messageEtat()}
    </section>
  );

  const assistance = assistanceAutorisee && montre('assistance') && (
    <section className="settings-group settings-theme settings-theme-assistance" id="parametres-assistance" aria-labelledby="parametres-assistance-titre">
      <div className="settings-group-title" id="parametres-assistance-titre">Assistance</div>
      <p className="small muted settings-intro">Choisissez le canal qui vous convient pour joindre l’équipe. Le signalement d’un problème reste accessible depuis votre profil.</p>
      <div className="settings-action-list">
        <BoutonAide contacts={contacts} libelle="Discussion directe" icone="message" depart="discussion" />
        <a className="btn settings-wide-action" href={contacts.whatsapp} target="_blank" rel="noopener noreferrer" data-support-action="whatsapp" onClick={() => setCanalOuvert('WhatsApp s’ouvre dans un nouvel onglet avec le contact enregistré.')}><Icon nom="whatsapp" taille={16} /> WhatsApp</a>
        <a className="btn settings-wide-action" href={`tel:${contacts.telephone.replace(/\s+/g, '')}`} data-support-action="appel" onClick={() => setCanalOuvert('Votre application Téléphone s’ouvre avec le numéro enregistré.')}><Icon nom="phone" taille={16} /> Appeler</a>
      </div>
      {canalOuvert && <p className="small settings-status" role="status" aria-live="polite">{canalOuvert}</p>}
      <div className="settings-about-row settings-about-row-detail"><button className="about-trigger" type="button" onClick={() => setAProposOuvert(true)} aria-label="À propos de Davar Académie" title="À propos de Davar Académie">?</button></div>
    </section>
  );

  return (
    <>
      {apparence}
      {notificationsSection}
      {securite}
      {coordonnees}
      {assistance}
      {aProposOuvert && <AProposCampus contacts={contacts} onFermer={() => setAProposOuvert(false)} />}
    </>
  );
}

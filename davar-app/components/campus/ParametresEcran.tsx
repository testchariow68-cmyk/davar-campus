'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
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

/** Les échelles du prototype : 90, 100, 110 et 125 %. */
const ECHELLES = [0.9, 1, 1.1, 1.25];

/**
 * PARAMÈTRES — `vSettings()` du prototype : apparence, notifications, pays
 * enregistré et moyens de nous joindre. Le téléphone reste dans cette même
 * section : son format suit le pays choisi.
 */
export function ParametresEcran({
  contacts,
  echelleInitiale,
  notificationsInitiales,
  paysInitial,
  telephoneInitial,
  empreinteActive,
  utilisateurId,
}: {
  contacts: Contacts;
  echelleInitiale: number;
  notificationsInitiales: boolean;
  paysInitial: string;
  telephoneInitial: string;
  empreinteActive: boolean;
  utilisateurId: string;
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
  const paysRef = useRef<HTMLDivElement | null>(null);
  const recherchePaysRef = useRef<HTMLInputElement | null>(null);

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
        setMessage(
          `Pays enregistré : ${selection.nom}. Votre numéro doit maintenant respecter le format ${selection.nom} (${selection.minimum} à ${selection.maximum} chiffres).`
        );
      } else {
        setMessage(`Pays enregistré : ${selection.nom}. Les moyens de paiement s’adapteront à ce choix.`);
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
    // L'appareil suit la décision. Le prototype se contentait d'afficher
    // « Notifications activées ✓ » : ici, il est réellement abonné, et la
    // notification part réellement. Sans permission du navigateur, la cloche
    // du campus continue de fonctionner — rien d'autre n'est promis.
    if (suivant) {
      const cle = await clePubliqueDuCampus();
      if (cle) await abonner(cle);
    } else {
      await desabonner();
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

  return (
    <>
      <div className="settings-about-row">
        <button
          className="about-trigger"
          type="button"
          onClick={() => setAProposOuvert(true)}
          aria-label="À propos de Davar Académie"
          title="À propos de Davar Académie"
        >
          ?
        </button>
      </div>
      <div className="grid g2 settings-layout" style={{ alignItems: 'start', maxWidth: 860 }}>
      <div className="card card-pad">
        <div className="eyebrow mb8">Apparence</div>
        <div className="row between settings-row">
          <span className="small">Mode sombre</span>
          <label className="switch">
            <input type="checkbox" checked={theme === 'dark'} onChange={basculerTheme} />
            <i />
          </label>
        </div>
        <div className="row between mt8 settings-row settings-scale-row">
          <span className="small">Taille des textes &amp; icônes</span>
          <div className="row settings-scale-options" style={{ gap: 4 }}>
            {ECHELLES.map((valeur) => (
              <button
                key={valeur}
                className={`btn btn-sm ${echelle === valeur ? 'btn-primary' : ''}`}
                style={{ padding: '4px 9px' }}
                aria-pressed={echelle === valeur}
                onClick={() => void changerEchelle(valeur)}
              >
                {Math.round(valeur * 100)}
              </button>
            ))}
          </div>
        </div>
        <div className="xs faint mt4">Réglez la taille de votre campus Ici et sur tous vos appareils</div>

        <div className="divider" />

        <div className="eyebrow mb8">Notifications</div>
        <div className="row between settings-row">
          <span className="small">Activer les notifications</span>
          <label className="switch">
            <input type="checkbox" checked={notifications} onChange={() => void basculerNotifications()} />
            <i />
          </label>
        </div>
        <div className="xs faint mt8">Recevez Les réponses de votre coach, De vos certificats En temps réel</div>

        <SecuriteEmpreinte activeInitiale={empreinteActive} utilisateurId={utilisateurId} />

        <div className="divider" />

        <div className="eyebrow mb8">Pays &amp; téléphone</div>
        <div className="field country-field" ref={paysRef}>
          <label htmlFor="campus-country-button">Pays du compte</label>
          <button
            id="campus-country-button"
            type="button"
            className="inp ctry-btn"
            onClick={basculerPays}
            aria-expanded={paysOuvert}
            aria-controls="campus-country-listbox"
            aria-haspopup="listbox"
            disabled={enregistrement !== null}
          >
            <span className="country-flag" aria-hidden="true">{pays?.drapeau ?? '🌍'}</span>
            <span className="wrap country-selected-name">
              <b>{(pays?.nom ?? paysInitial) || 'Choisir mon pays'}</b>
              <small>{pays ? `Indicatif ${pays.indicatif || 'international'}` : 'Sélectionnez votre pays'}</small>
            </span>
            <Icon nom="chevD" taille={14} />
          </button>
          {paysOuvert && (
            <div className="ctry-pop country-pop" role="dialog" aria-label="Choisir un pays">
              <div className="country-search">
                <Icon nom="search" taille={15} />
                <input
                  ref={recherchePaysRef}
                  className="inp"
                  value={recherchePays}
                  onChange={(event) => setRecherchePays(event.target.value)}
                  placeholder="Rechercher un pays…"
                  autoComplete="off"
                  aria-label="Rechercher un pays"
                />
              </div>
              <div className="ctry-list country-list" id="campus-country-listbox" role="listbox" aria-label="Pays disponibles">
                {paysFiltres.length ? (
                  paysFiltres.map((element) => (
                    <button
                      type="button"
                      className={`ctry-it country-option ${pays?.code === element.code ? 'on' : ''}`}
                      key={element.code}
                      role="option"
                      aria-selected={pays?.code === element.code}
                      onClick={() => void choisirPays(element)}
                      disabled={enregistrement !== null}
                    >
                      <span className="country-option-flag" aria-hidden="true">{element.drapeau}</span>
                      <span className="wrap">
                        <b>{element.nom}</b>
                        <small>{element.indicatif || 'Indicatif selon votre opérateur'}</small>
                      </span>
                      {pays?.code === element.code && <Icon nom="check" taille={15} />}
                    </button>
                  ))
                ) : (
                  <div className="xs muted country-empty">Aucun pays trouvé.</div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="field phone-field">
          <label htmlFor="campus-settings-phone">Numéro de téléphone</label>
          <div className="phone-input-row">
            <input
              id="campus-settings-phone"
              className="inp"
              type="tel"
              value={telephone}
              onChange={(event) => {
                setTelephone(event.target.value);
                setTelephoneModifie(true);
              }}
              placeholder={pays?.indicatif ? `${pays.indicatif} …` : 'Votre numéro'}
              autoComplete="tel"
              aria-invalid={telephoneValide === false}
              aria-describedby="campus-phone-state"
            />
            <button
              type="button"
              className={`btn btn-sm ${telephoneModifie ? 'btn-primary' : ''}`}
              onClick={() => void enregistrerTelephone()}
              disabled={enregistrement !== null}
            >
              {enregistrement === 'telephone' ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
          <div className="xs mt4 phone-state" id="campus-phone-state" role="status" aria-live="polite">
            {!telephone.trim() ? (
              <span className="faint">Facultatif — utilisé pour le paiement et les rappels.</span>
            ) : telephoneValide === true ? (
              <span className="phone-valid"><Icon nom="check" taille={13} /> Numéro conforme pour {pays?.nom}.</span>
            ) : pays ? (
              <span className="phone-invalid"><Icon nom="alert" taille={13} /> Vérifiez le numéro ({pays.minimum} à {pays.maximum} chiffres).</span>
            ) : (
              <span className="phone-invalid">Choisissez un pays pour valider ce numéro.</span>
            )}
          </div>
        </div>
        {message && (
          <div className="xs faint mt8 settings-status" role="status" aria-live="polite">
            {message}
          </div>
        )}
      </div>

      <div className="card card-pad">
        <div className="eyebrow mb8">Support</div>
        <p className="xs muted mb8">La Discussion directe ouvre le même fil Support que le bouton d’aide ; le signalement reçoit une réponse sous 48 h maximum.</p>
        <BoutonAide
          contacts={contacts}
          libelle="Discussion directe"
          icone="message"
          depart="discussion"
        />
        <a
          className="btn"
          style={{ width: '100%', marginBottom: 8 }}
          href={contacts.whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          data-support-action="whatsapp"
          onClick={() => setCanalOuvert('WhatsApp s’ouvre dans un nouvel onglet avec le contact enregistré.')}
        >
          <Icon nom="whatsapp" taille={16} /> WhatsApp
        </a>
        <a
          className="btn"
          style={{ width: '100%', marginBottom: 8 }}
          href={`tel:${contacts.telephone.replace(/\s+/g, '')}`}
          data-support-action="appel"
          onClick={() => setCanalOuvert('Votre application Téléphone s’ouvre avec le numéro enregistré.')}
        >
          <Icon nom="phone" taille={16} /> Appeler
        </a>
        <BoutonAide contacts={contacts} libelle="Signaler un problème" icone="mail" depart="report" style={{ marginBottom: 0 }} />
        {canalOuvert && (
          <div className="xs support-action-status" role="status" aria-live="polite">
            {canalOuvert}
          </div>
        )}
      </div>
      </div>
      {aProposOuvert && <AProposCampus contacts={contacts} onFermer={() => setAProposOuvert(false)} />}
    </>
  );
}

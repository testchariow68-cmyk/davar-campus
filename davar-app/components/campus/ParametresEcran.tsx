'use client';

import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { BoutonAide, type Contacts } from './PanneauAide';
import { abonner, desabonner } from '@/lib/client/push';
import { SecuriteEmpreinte } from './SecuriteEmpreinte';
import { appliquerEchelleAffichage } from './EchelleAffichage';
import { AProposCampus } from './AProposCampus';

/** Les échelles du prototype : 90, 100, 110 et 125 %. */
const ECHELLES = [0.9, 1, 1.1, 1.25];

const DRAPEAUX: Record<string, string> = {
  'Côte d’Ivoire': '🇨🇮',
  "Côte d'Ivoire": '🇨🇮',
  Sénégal: '🇸🇳',
  Mali: '🇲🇱',
  Bénin: '🇧🇯',
  Togo: '🇹🇬',
  'Burkina Faso': '🇧🇫',
  Guinée: '🇬🇳',
  Niger: '🇳🇪',
  Ghana: '🇬🇭',
  Nigeria: '🇳🇬',
  Cameroun: '🇨🇲',
  France: '🇫🇷',
};

function drapeauPour(pays: string): string {
  return DRAPEAUX[pays] ?? '🌍';
}

/**
 * PARAMÈTRES — `vSettings()` du prototype : apparence, notifications, pays
 * enregistré et moyens de nous joindre. Le téléphone et le pays sont affichés
 * comme des données de compte : cette page ne les modifie plus.
 */
export function ParametresEcran({
  contacts,
  echelleInitiale,
  notificationsInitiales,
  telephoneInitial,
  paysInitial,
  empreinteActive,
  utilisateurId,
}: {
  contacts: Contacts;
  echelleInitiale: number;
  notificationsInitiales: boolean;
  telephoneInitial: string;
  paysInitial: string;
  empreinteActive: boolean;
  utilisateurId: string;
}) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [echelle, setEchelle] = useState(echelleInitiale);
  const [notifications, setNotifications] = useState(notificationsInitiales);
  const [message, setMessage] = useState<string | null>(null);
  const [canalOuvert, setCanalOuvert] = useState<string | null>(null);
  const [aProposOuvert, setAProposOuvert] = useState(false);

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  }, []);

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

        <div className="eyebrow mb8">Pays</div>
        <div className="account-country" aria-label={`Pays enregistré : ${paysInitial || 'non renseigné'}`}>
          <span className="account-country-flag" aria-hidden="true">{drapeauPour(paysInitial)}</span>
          <span className="wrap">
            <b>{paysInitial || 'Pays non renseigné'}</b>
            <small>Pays enregistré sur votre compte</small>
          </span>
          <Icon nom="checkCircle" taille={17} />
        </div>
        <div className="account-phone">
          <span className="small">Téléphone enregistré</span>
          <b>{telephoneInitial || 'Non renseigné'}</b>
        </div>
        {message && (
          <div className="xs faint mt8" role="status">
            {message}
          </div>
        )}
      </div>

      <div className="card card-pad">
        <div className="eyebrow mb8">Support</div>
        <p className="xs muted mb8">Chaque action ouvre son vrai canal : conversation enregistrée, WhatsApp, téléphone ou signalement.</p>
        <BoutonAide contacts={contacts} libelle="Discussion en direct" icone="message" depart="discussion" />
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
        <BoutonAide contacts={contacts} libelle="Report" icone="mail" depart="report" style={{ marginBottom: 0 }} />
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

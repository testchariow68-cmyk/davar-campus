'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/campus/Icon';
import { teinte } from '@/components/campus/CarteFormation';
import { TurnstileWidget } from '@/components/TurnstileWidget';

type FedaPayTransaction = { id?: number | string; status?: string };
type FedaPayComplete = { reason?: unknown; transaction?: FedaPayTransaction };
type FedaPayOptions = {
  public_key: string;
  environment: 'sandbox' | 'live';
  locale: 'fr';
  transaction: { id: number; amount: number; description: string };
  currency: { iso: 'XOF' };
  customer: { firstname: string; lastname: string; email: string };
  onComplete: (response: FedaPayComplete) => void;
};
type FedaPayApi = {
  init: (target: HTMLElement, options: FedaPayOptions) => unknown;
};

declare global {
  interface Window {
    FedaPay?: FedaPayApi;
  }
}

const MESSAGES: Record<string, string> = {
  paiement_non_configure:
    'Le paiement en ligne n’est pas encore ouvert. Réessayez dans un instant, ou écrivez-nous pour payer par un autre moyen.',
  paiement_indisponible_en_vue_test: 'Le paiement est désactivé dans une vue de démonstration.',
  deja_acquise: 'Vous possédez déjà cette formation.',
  invalide: 'Vérifiez votre nom et votre adresse e-mail.',
  fournisseur_indisponible:
    'Le service de paiement ne répond pas. Réessayez dans un instant, ou écrivez-nous pour payer par un autre moyen.',
  fournisseur_refuse:
    "Le service de paiement a refusé l'ouverture de la transaction. Réessayez, ou écrivez-nous pour payer par un autre moyen.",
  enregistrement_indisponible: 'La transaction n’a pas pu être enregistrée. Aucun accès n’a été ouvert.',
  introuvable: 'Cette formation n’est plus disponible.',
  rate_limited: 'Trop de tentatives rapprochées. Réessayez plus tard.',
  origin_not_configured: 'Le domaine public du campus n’est pas encore configuré.',
  paiement_refuse:
    'Le paiement n’a pas abouti : aucun accès n’a été ouvert. Vous pouvez réessayer.',
  paiement_attente:
    'Le paiement est en cours de confirmation : aucun accès n’est ouvert sur ce seul retour. Rechargez cette page dans un instant.',
  unavailable: 'Service momentanément indisponible. Réessayez plus tard.',
  bot_detected: 'Requête refusée.',
  security_challenge_failed: 'Vérification anti-robot échouée. Rechargez le contrôle et réessayez.',
  security_not_configured: 'La protection anti-robot n’est pas encore configurée sur ce serveur.',
  security_required: 'Validez la vérification anti-robot avant de continuer.',
};

function argent(valeur: number): string {
  return `${valeur.toLocaleString('fr-FR')} FCFA`;
}

function morceauxNom(nom: string): { firstname: string; lastname: string } {
  const morceaux = nom.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  const firstname = morceaux.shift() || 'Étudiant';
  return { firstname, lastname: morceaux.join(' ') || firstname };
}

function chargerFedaPay(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('navigateur_requis'));
  if (window.FedaPay) return Promise.resolve();
  const id = 'davar-fedapay-checkout-script';
  const deja = document.getElementById(id) as HTMLScriptElement | null;
  return new Promise((resolve, reject) => {
    const script = deja ?? document.createElement('script');
    const termine = (ok: boolean) => (ok && window.FedaPay ? resolve() : reject(new Error('checkout_indisponible')));
    script.addEventListener('load', () => termine(true), { once: true });
    script.addEventListener('error', () => termine(false), { once: true });
    if (!deja) {
      script.id = id;
      script.src = 'https://cdn.fedapay.com/checkout.js?v=1.1.7';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  });
}

export type FormationCommande = {
  id: string;
  title: string;
  prixCfa: number;
};

type CheckoutConfig = {
  transactionId: string;
  publicKey: string;
  environment: 'sandbox' | 'live';
};

/**
 * Commande publique DAVAR : un visiteur peut acheter sans session et un compte
 * connecté peut ajouter une formation. Le formulaire DAVAR ne demande jamais
 * de carte ni de numéro mobile ; ces données sont saisies dans Checkout.js.
 */
export function Commande({
  formation,
  nom,
  email,
  connecte,
  dejaAcquise,
  retourPaiement = null,
  etapeInitiale = 1,
  turnstileSiteKey,
  turnstileRequired,
}: {
  formation: FormationCommande;
  /** Nom et e-mail du compte connecté, ou valeurs déjà connues après un retour invité. */
  nom: string;
  email: string;
  connecte: boolean;
  dejaAcquise: boolean;
  retourPaiement?: 'confirme' | 'refuse' | 'attente' | null;
  etapeInitiale?: 1 | 2 | 3;
  turnstileSiteKey: string | null;
  turnstileRequired: boolean;
}) {
  const [etape, setEtape] = useState<1 | 2 | 3>(etapeInitiale);
  const [nomAcheteur, setNomAcheteur] = useState(nom);
  const [emailAcheteur, setEmailAcheteur] = useState(email);
  const [website, setWebsite] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [envoi, setEnvoi] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutConfig | null>(null);
  const [checkoutPret, setCheckoutPret] = useState(false);
  const [erreur, setErreur] = useState<string | null>(
    retourPaiement === 'refuse'
      ? MESSAGES.paiement_refuse
      : retourPaiement === 'attente'
        ? MESSAGES.paiement_attente
        : null
  );
  const boutonFedaPay = useRef<HTMLButtonElement>(null);

  const teinteFormation = teinte(formation.id);
  const nomAffiche = connecte ? nom : nomAcheteur;
  const emailAffiche = connecte ? email : emailAcheteur;

  useEffect(() => {
    if (!checkout || !boutonFedaPay.current) return undefined;
    let annule = false;
    setCheckoutPret(false);
    chargerFedaPay()
      .then(() => {
        if (annule || !boutonFedaPay.current || !window.FedaPay) return;
        const client = morceauxNom(nomAffiche || 'Étudiant DAVAR');
        window.FedaPay.init(boutonFedaPay.current, {
          public_key: checkout.publicKey,
          environment: checkout.environment,
          locale: 'fr',
          transaction: {
            id: Number(checkout.transactionId),
            amount: formation.prixCfa,
            description: formation.title,
          },
          currency: { iso: 'XOF' },
          customer: { firstname: client.firstname, lastname: client.lastname, email: emailAffiche },
          onComplete: (response) => {
            const transaction = response?.transaction ?? {};
            const transactionId = String(transaction.id ?? checkout.transactionId);
            const status = String(transaction.status ?? 'pending').toLowerCase();
            const resultat = ['approved', 'transferred'].includes(status) ? 'approved' : status || 'pending';
            window.location.assign(
              `/achat/${encodeURIComponent(formation.id)}?transaction_id=${encodeURIComponent(transactionId)}&status=${encodeURIComponent(resultat)}`
            );
          },
        });
        setCheckoutPret(true);
      })
      .catch(() => {
        if (!annule) setErreur(MESSAGES.fournisseur_indisponible);
      });
    return () => {
      annule = true;
      setCheckoutPret(false);
    };
  }, [checkout, emailAffiche, formation.id, formation.prixCfa, formation.title, nomAffiche]);

  function continuer() {
    if (!connecte) {
      if (nomAcheteur.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAcheteur.trim())) {
        setErreur(MESSAGES.invalide);
        return;
      }
    }
    setErreur(null);
    setEtape(2);
  }

  async function payer() {
    if (!connecte) {
      if (nomAcheteur.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAcheteur.trim())) {
        setErreur(MESSAGES.invalide);
        setEtape(1);
        return;
      }
    }
    if (turnstileRequired && !turnstileToken) {
      setErreur(MESSAGES.security_required);
      return;
    }
    setEnvoi(true);
    setErreur(null);
    try {
      const response = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          trainingId: formation.id,
          name: connecte ? undefined : nomAcheteur.trim(),
          email: connecte ? undefined : emailAcheteur.trim(),
          website,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      setTurnstileToken('');
      setTurnstileResetKey((value) => value + 1);
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        transactionId?: string;
        publicKey?: string;
        environment?: 'sandbox' | 'live';
      };
      if (!response.ok) {
        setErreur(MESSAGES[payload.error ?? 'unavailable'] ?? MESSAGES.unavailable);
        return;
      }
      if (!payload.transactionId || !payload.publicKey || !payload.environment) {
        setErreur(MESSAGES.fournisseur_refuse);
        return;
      }
      setCheckout({
        transactionId: payload.transactionId,
        publicKey: payload.publicKey,
        environment: payload.environment,
      });
    } catch {
      setErreur(MESSAGES.unavailable);
    } finally {
      setEnvoi(false);
    }
  }

  if (dejaAcquise && etapeInitiale !== 3) {
    return (
      <div className="card lock-hero" style={{ maxWidth: 560, margin: '40px auto' }}>
        <div className="lk" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>
          <Icon nom="checkCircle" taille={26} />
        </div>
        <h2>Vous possédez déjà cette formation</h2>
        <p className="muted mt8 small">Aucun double achat, aucun double compte : elle est déjà dans votre espace.</p>
        <Link className="btn btn-primary mt16" href={`/campus/formation/${formation.id}`}>
          Ouvrir la formation
        </Link>
      </div>
    );
  }

  const confirme = retourPaiement === 'confirme' && etapeInitiale === 3;
  return (
    <div style={{ maxWidth: 920, margin: '0 auto' }}>
      <div className="breadcrumb">
        <Link href={connecte ? '/campus/catalogue' : '/'}>{connecte ? 'Catalogue' : 'Davar Académie'}</Link>
        <Icon nom="chevR" taille={12} />
        <span>Commande</span>
      </div>

      <div className="steps-mini mb16">
        <b className={etape >= 1 ? 'on' : ''}>1 · Compte</b>
        <Icon nom="chevR" taille={12} />
        <b className={etape >= 2 ? 'on' : ''}>2 · Paiement</b>
        <Icon nom="chevR" taille={12} />
        <b className={etape >= 3 ? 'on' : ''}>3 · Confirmation</b>
      </div>

      {retourPaiement && retourPaiement !== 'confirme' && erreur && (
        <div className="banner err mb16" role="alert"><span>{erreur}</span></div>
      )}

      <div className="grid" style={{ gridTemplateColumns: '1.5fr 1fr', alignItems: 'start' }}>
        <div className="card card-pad">
          {etape === 1 && (
            <>
              <h3 style={{ fontSize: 15 }}>{connecte ? 'Compte existant détecté' : 'Créer mon accès après le paiement'}</h3>
              {connecte ? (
                <div className="banner info mt8 mb16">
                  <Icon nom="shieldCheck" taille={15} />
                  <span>
                    Vous êtes connecté(e) en tant que <b>{nom}</b> ({email}). La formation sera ajoutée à <b>ce compte</b>.
                  </span>
                </div>
              ) : (
                <>
                  <div className="banner info mt8 mb16">
                    <Icon nom="shieldCheck" taille={15} />
                    <span className="small">
                      Aucun compte préalable n’est nécessaire. Après la confirmation FedaPay, nous vous enverrons un lien
                      pour confirmer votre adresse et choisir votre code secret.
                    </span>
                  </div>
                  <div className="field">
                    <label htmlFor="payName">Nom complet</label>
                    <input
                      id="payName"
                      className="inp"
                      value={nomAcheteur}
                      onChange={(event) => setNomAcheteur(event.target.value)}
                      autoComplete="name"
                      maxLength={21}
                      placeholder="Votre nom"
                    />
                  </div>
                  <div className="field mt12">
                    <label htmlFor="payEmail">Adresse e-mail</label>
                    <input
                      id="payEmail"
                      className="inp"
                      type="email"
                      value={emailAcheteur}
                      onChange={(event) => setEmailAcheteur(event.target.value)}
                      autoComplete="email"
                      maxLength={254}
                      placeholder="vous@exemple.com"
                    />
                  </div>
                </>
              )}
              <button type="button" className="btn btn-primary btn-lg btn-block" onClick={continuer}>
                Continuer vers le paiement <Icon nom="arrowR" taille={14} />
              </button>
            </>
          )}

          {etape === 2 && (
            <>
              <div className="eyebrow">Paiement sécurisé FedaPay</div>
              <h3 style={{ fontSize: 15, marginTop: 6 }}>Moyens de paiement disponibles</h3>
              <p className="xs muted mt4">
                FedaPay vous présente les moyens activés sur le compte marchand dans son checkout sécurisé : Mobile
                Money, cartes ou autres moyens disponibles. DAVAR ne demande ni carte ni numéro mobile et ne reçoit pas
                ces données.
              </p>
              <input
                className="security-honeypot"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
              />
              <TurnstileWidget
                siteKey={turnstileSiteKey}
                onToken={setTurnstileToken}
                resetKey={turnstileResetKey}
                id="davar-turnstile-checkout"
              />

              {erreur && <div className="banner err mt16" role="alert"><span>{erreur}</span></div>}

              {!checkout ? (
                <button type="button" className="btn btn-primary btn-lg btn-block mt16" onClick={payer} disabled={envoi}>
                  <Icon nom="key" taille={15} /> {envoi ? 'Préparation…' : `Payer ${argent(formation.prixCfa)}`}
                </button>
              ) : (
                <button
                  ref={boutonFedaPay}
                  type="button"
                  className="btn btn-primary btn-lg btn-block mt16"
                  disabled={!checkoutPret}
                >
                  <Icon nom="key" taille={15} /> {checkoutPret ? 'Ouvrir le paiement sécurisé FedaPay' : 'Chargement du paiement…'}
                </button>
              )}

              <div className="xs faint mt8" style={{ textAlign: 'center' }}>
                La formation ne sera activée qu’après une confirmation serveur FedaPay.
              </div>
            </>
          )}

          {etape === 3 && (
            <div style={{ textAlign: 'center', padding: '10px 0' }}>
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: '50%',
                  background: 'var(--green-soft)',
                  color: 'var(--green)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto',
                }}
              >
                <Icon nom="checkCircle" taille={30} />
              </div>
              <h2 style={{ fontSize: 19, marginTop: 14 }}>Paiement confirmé 🎉</h2>
              <p className="muted small mt8">
                <b>{argent(formation.prixCfa)}</b> confirmé pour « <b>{formation.title}</b> ».
              </p>
              <div className="banner ok mt16" style={{ textAlign: 'left' }}>
                <Icon nom="zap" taille={15} />
                <span className="small">
                  {connecte || confirme ? (
                    <>
                      <b>La formation est activée sur votre compte.</b>
                      <br />
                      Vous pouvez commencer dès maintenant.
                    </>
                  ) : (
                    <>
                      <b>Votre accès est en cours d’activation par e-mail.</b>
                      <br />
                      Consultez {emailAffiche || 'votre boîte e-mail'} pour confirmer votre adresse et choisir votre code secret.
                    </>
                  )}
                </span>
              </div>
              <div className="row mt24" style={{ justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                {connecte && (
                  <Link className="btn btn-primary" href={`/campus/formation/${formation.id}`}>
                    Commencer la formation <Icon nom="arrowR" taille={14} />
                  </Link>
                )}
                <Link className="btn" href={connecte ? '/campus' : '/'}>
                  {connecte ? 'Retour au tableau de bord' : 'Retour au site'}
                </Link>
              </div>
            </div>
          )}
        </div>

        <div className="card" style={{ overflow: 'hidden' }}>
          <div
            className="t-cover"
            style={{
              height: 110,
              background: `linear-gradient(140deg,hsl(${teinteFormation} 45% 12%) 0%,hsl(${teinteFormation} 55% 22%) 55%,hsl(${teinteFormation} 48% 32%) 100%)`,
            }}
          >
            <span className="mono">{formation.title.slice(0, 2).toUpperCase()}</span>
          </div>
          <div className="card-pad">
            <div className="eyebrow">Récapitulatif</div>
            <h3 style={{ fontSize: 14.5, marginTop: 4 }}>{formation.title}</h3>
            <div className="divider" />
            <div className="row between small"><span className="muted">Formation</span><b>{argent(formation.prixCfa)}</b></div>
            <div className="row between small mt8"><span className="muted">Accès</span><b>12 mois à partir de l’achat</b></div>
            <div className="row between small mt8"><span className="muted">Certificat</span><b>Inclus</b></div>
            <div className="divider" />
            <div className="row between"><b>Total</b><b className="price">{argent(formation.prixCfa)}</b></div>
          </div>
        </div>
      </div>
    </div>
  );
}

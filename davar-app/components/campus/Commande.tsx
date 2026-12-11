'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/campus/Icon';
import { teinte } from '@/components/campus/CarteFormation';
import { paysParNom } from '@/lib/countries';
import { TurnstileWidget } from '@/components/TurnstileWidget';

const MESSAGES: Record<string, string> = {
  paiement_non_configure:
    'Le paiement en ligne n’est pas encore branché : réessayez dans un instant, ou écrivez-nous pour payer par un autre moyen.',
  deja_acquise: 'Vous possédez déjà cette formation.',
  invalide: 'Vérifiez le numéro de téléphone indiqué.',
  fournisseur_indisponible:
    "Le service de paiement ne répond pas. Réessayez dans un instant, ou écrivez-nous pour payer par un autre moyen.",
  fournisseur_refuse:
    "Le service de paiement a refusé l'ouverture de la transaction. Réessayez, ou écrivez-nous pour payer par un autre moyen.",
  introuvable: 'Cette formation n’est plus disponible.',
  paiement_refuse:
    'Le paiement n’a pas abouti : aucun montant n’a été débité et la formation n’a pas été ajoutée. Vous pouvez réessayer.',
  paiement_attente:
    'Le paiement est en cours de confirmation : la formation sera ajoutée à votre compte dès que le service l’a confirmé. Rechargez cette page dans un instant.',
  unavailable: 'Service momentanément indisponible. Réessayez plus tard.',
  bot_detected: 'Requête refusée.',
  security_challenge_failed: 'Vérification anti-robot échouée. Rechargez le contrôle et réessayez.',
  security_not_configured: 'La protection anti-robot n’est pas encore configurée sur ce serveur.',
  security_required: 'Validez la vérification anti-robot avant de continuer.',
  rate_limited: 'Trop de tentatives en peu de temps. Attendez quelques minutes avant de réessayer.',
};

function argent(valeur: number): string {
  return `${valeur.toLocaleString('fr-FR')} FCFA`;
}

export type FormationCommande = {
  id: string;
  title: string;
  prixCfa: number;
};

/**
 * COMMANDE — `vCheckout()` du prototype : 1 · Compte, 2 · Paiement,
 * 3 · Confirmation. La formation est toujours ajoutée au compte connecté :
 * jamais de doublon de compte lors d'un nouvel achat.
 */
export function Commande({
  formation,
  nom,
  email,
  telephoneInitial,
  paysInitial,
  dejaAcquise,
  retourPaiement = null,
  etapeInitiale = 1,
  turnstileSiteKey,
  turnstileRequired,
}: {
  formation: FormationCommande;
  nom: string;
  email: string;
  telephoneInitial: string;
  paysInitial: string;
  dejaAcquise: boolean;
  /** Ce qu'a répondu le fournisseur au retour de paiement, s'il y en a eu un. */
  retourPaiement?: 'refuse' | 'attente' | null;
  /** 3 quand le serveur vient de confirmer le paiement : la confirmation prime. */
  etapeInitiale?: 1 | 2 | 3;
  turnstileSiteKey: string | null;
  turnstileRequired: boolean;
}) {
  const [etape, setEtape] = useState<1 | 2 | 3>(etapeInitiale);
  const [telephone, setTelephone] = useState(telephoneInitial);
  const [website, setWebsite] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(
    retourPaiement === 'refuse'
      ? MESSAGES.paiement_refuse
      : retourPaiement === 'attente'
        ? MESSAGES.paiement_attente
        : null
  );

  const teinteFormation = teinte(formation.id);
  const pays = paysParNom(paysInitial);
  const mobileMoneyDisponible = pays?.mobileMoney ?? true;

  async function payer() {
    if (telephone.trim().length < 8) {
      setErreur(MESSAGES.invalide);
      return;
    }
    if (turnstileRequired && !turnstileSiteKey) {
      setErreur(MESSAGES.security_not_configured);
      return;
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
          phone: telephone.trim(),
          website,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      setTurnstileToken('');
      setTurnstileResetKey((value) => value + 1);
      const payload = (await response.json().catch(() => ({}))) as { error?: string; lien?: string };
      if (!response.ok) {
        setErreur(MESSAGES[payload.error ?? 'unavailable'] ?? MESSAGES.unavailable);
        return;
      }
      if (payload.lien) {
        // Le fournisseur encaisse sur SA page : notre application ne voit
        // jamais la carte ni le numéro mobile.
        window.location.assign(payload.lien);
        return;
      }
      setEtape(3);
    } catch {
      setErreur(MESSAGES.unavailable);
    } finally {
      setEnvoi(false);
    }
  }

  // La confirmation du paiement prime : sans cela, l'étudiant qui revient
  // d'un paiement réussi lirait « vous possédez déjà cette formation » au lieu
  // de la confirmation qu'il attend.
  if (dejaAcquise && etapeInitiale !== 3) {
    return (
      <div className="card lock-hero" style={{ maxWidth: 560, margin: '40px auto' }}>
        <div className="lk" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>
          <Icon nom="checkCircle" taille={26} />
        </div>
        <h2>Vous possédez déjà cette formation</h2>
        <p className="muted mt8 small">
          Aucun double achat, aucun double compte : elle est déjà dans votre espace.
        </p>
        <Link className="btn btn-primary mt16" href={`/campus/formation/${formation.id}`}>
          Ouvrir la formation
        </Link>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 920, margin: '0 auto' }}>
      <div className="breadcrumb">
        <Link href="/campus/catalogue">Catalogue</Link>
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

      {retourPaiement && erreur && (
        <div className="banner err mb16" role="alert">
          <span>{erreur}</span>
        </div>
      )}

      <div className="grid" style={{ gridTemplateColumns: '1.5fr 1fr', alignItems: 'start' }}>
        <div className="card card-pad">
          {etape === 1 && (
            <>
              <h3 style={{ fontSize: 15 }}>Compte existant détecté</h3>
              <div className="banner info mt8 mb16">
                <Icon nom="shieldCheck" taille={15} />
                <span>
                  Vous êtes connecté(e) en tant que <b>{nom}</b> ({email}). La formation sera ajoutée à{' '}
                  <b>ce compte</b> — jamais de doublon de compte lors d’un nouvel achat.
                </span>
              </div>
              <div className="field">
                <label htmlFor="payPhone">Téléphone pour le paiement</label>
                <input
                  id="payPhone"
                  className="inp"
                  value={telephone}
                  onChange={(event) => setTelephone(event.target.value)}
                  placeholder={pays?.indicatif ? `${pays.indicatif} …` : '+225 …'}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                onClick={() => setEtape(2)}
              >
                Continuer vers le paiement <Icon nom="arrowR" taille={14} />
              </button>
            </>
          )}

          {etape === 2 && (
            <>
              <div className="eyebrow">Paiement sécurisé — voie universelle</div>
              <h3 style={{ fontSize: 15, marginTop: 6 }}>
                {mobileMoneyDisponible ? 'Mobile money ou carte bancaire' : 'Carte bancaire internationale'}
              </h3>
              <p className="xs muted mt4">
                {mobileMoneyDisponible
                  ? 'Wave, Orange Money, MTN MoMo, Moov Money et cartes internationales : un seul paiement sécurisé, adapté à votre pays.'
                  : 'Votre pays est configuré pour un paiement par carte bancaire internationale sécurisé.'}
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

              {erreur && (
                <div className="banner err mt16" role="alert">
                  <span>{erreur}</span>
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary btn-lg btn-block mt16"
                onClick={payer}
                disabled={envoi}
              >
                <Icon nom="key" taille={15} />{' '}
                {envoi ? 'Redirection…' : `Payer ${argent(formation.prixCfa)}`}
              </button>

              <div className="xs faint mt8" style={{ textAlign: 'center' }}>
                Vous serez redirigé vers la page de paiement sécurisée.
                <br />
                Confirmation instantanée : la formation est ajoutée à votre compte.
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
              <h2 style={{ fontSize: 19, marginTop: 14 }}>Achat confirmé 🎉</h2>
              <p className="muted small mt8">
                Paiement de <b>{argent(formation.prixCfa)}</b> confirmé. La formation «{' '}
                <b>{formation.title}</b> » a été <b>ajoutée à votre compte existant</b> ({email}).
              </p>
              <div className="banner ok mt16" style={{ textAlign: 'left' }}>
                <Icon nom="zap" taille={15} />
                <span className="small">
                  <b>Paiement confirmé : votre formation est activée.</b>
                  <br />
                  Aucun nouveau compte n’a été créé.
                </span>
              </div>
              <div className="row mt24" style={{ justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                <Link className="btn btn-primary" href={`/campus/formation/${formation.id}`}>
                  Commencer la formation <Icon nom="arrowR" taille={14} />
                </Link>
                <Link className="btn" href="/campus">
                  Retour au tableau de bord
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
            <div className="row between small">
              <span className="muted">Formation</span>
              <b>{argent(formation.prixCfa)}</b>
            </div>
            <div className="row between small mt8">
              <span className="muted">Accès</span>
              <b>12 mois à partir de l’achat</b>
            </div>
            <div className="row between small mt8">
              <span className="muted">Certificat</span>
              <b>Inclus</b>
            </div>
            <div className="divider" />
            <div className="row between">
              <b>Total</b>
              <b className="price">{argent(formation.prixCfa)}</b>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

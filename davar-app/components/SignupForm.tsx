'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/campus/Icon';
import { deriveClientKey, fetchDerivationParameters } from '@/lib/client/derive';
import { TurnstileWidget } from './TurnstileWidget';

/**
 * INSCRIPTION EN DEUX ÉTAPES — à l'identique du prototype.
 *
 * Le prototype (vSignup, js/views-student.js ligne 82) ne demande d'abord que
 * l'adresse e-mail, avec un bouton « Vérifier mon e-mail ». La configuration du
 * compte n'apparaît qu'ensuite, une fois l'adresse reconnue. Tous les textes et
 * tous les libellés ci-dessous sont ceux du prototype, sans ajout.
 */
const MESSAGES: Record<string, string> = {
  invalid_input: 'Vérifiez le nom, l’adresse e-mail et le mot de passe (8 caractères minimum).',
  email_taken: 'Un compte existe déjà avec cet e-mail : connectez-vous.',
  no_purchase:
    'Aucun achat ni invitation trouvé pour cet e-mail. Entrez l’adresse e-mail utilisée lors de votre achat, c’est celui sur lequel vous avez reçu le message de succès de votre achat.',
  invitation_invalide: 'Ce lien d’invitation n’est plus valable. Demandez une nouvelle invitation.',
  rate_limited: 'Trop de créations depuis cette connexion. Patientez avant de réessayer.',
  email_delivery_not_configured:
    'Les inscriptions sont fermées : l’envoi d’e-mails de confirmation n’est pas encore configuré sur ce serveur.',
  origin_refused: 'Requête refusée : origine non reconnue.',
  not_configured: 'Les inscriptions ne sont pas encore configurées sur ce serveur.',
  unavailable: 'Service momentanément indisponible. Réessayez plus tard.',
  bot_detected: 'Requête refusée.',
  security_challenge_failed: 'Vérification anti-robot échouée. Rechargez le contrôle et réessayez.',
  security_not_configured: 'La protection anti-robot n’est pas encore configurée sur ce serveur.',
  security_required: 'Validez la vérification anti-robot avant de continuer.',
};

type Result = { mode: 'sent'; photoPerdue?: boolean } | { mode: 'dev'; url: string };

export function SignupForm({
  invitation,
  turnstileSiteKey,
  turnstileRequired,
}: {
  invitation?: string;
  turnstileSiteKey: string | null;
  turnstileRequired: boolean;
} = { turnstileSiteKey: null, turnstileRequired: false }) {
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [formations, setFormations] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileTokenUsed, setTurnstileTokenUsed] = useState(false);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [photoApercu, setPhotoApercu] = useState<string | null>(null);
  const [photoDonnees, setPhotoDonnees] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  /** Étape 1 : l'e-mail d'achat, et rien d'autre. */
  async function verifierEmail(event: React.FormEvent) {
    event.preventDefault();
    setBusy('checking');
    setError(null);
    if (turnstileRequired && turnstileTokenUsed) {
      setTurnstileToken('');
      setTurnstileTokenUsed(false);
      setTurnstileResetKey((value) => value + 1);
      setError('Nouvelle tentative : validez à nouveau la vérification anti-robot.');
      setBusy(null);
      return;
    }
    if (turnstileRequired && !turnstileToken) {
      setError(MESSAGES.security_required);
      setBusy(null);
      return;
    }
    try {
      if (turnstileRequired) setTurnstileTokenUsed(true);
      const response = await fetch('/api/auth/verifier-achat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email,
          ...(invitation ? { invitation } : {}),
          website,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        formations?: number;
      };
      if (!response.ok || !payload.ok) {
        // Le jeton reste marqué consommé, mais aucun widget ne se réinitialise
        // automatiquement. Le prochain essai demandera explicitement un nouveau jeton.
        setError(MESSAGES[payload.error ?? 'unavailable'] ?? 'Adresse non reconnue.');
        return;
      }
      // La seconde étape est une action distincte et reçoit son propre jeton.
      setTurnstileToken('');
      setTurnstileTokenUsed(false);
      setTurnstileResetKey((value) => value + 1);
      setFormations(payload.formations ?? 0);
      setStep(2);
    } catch {
      setError(MESSAGES.unavailable);
    } finally {
      setBusy(null);
    }
  }

  /** La photo est facultative : elle est lue ici, jamais envoyée ailleurs. */
  function choisirPhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const fichier = event.target.files?.[0];
    if (!fichier) {
      setPhotoApercu(null);
      setPhotoDonnees(null);
      return;
    }
    if (fichier.size > 400 * 1024) {
      setError('Photo trop lourde : 400 Ko au plus à l’inscription. Vous pourrez la changer depuis votre profil.');
      setPhotoApercu(null);
      setPhotoDonnees(null);
      return;
    }
    const lecteur = new FileReader();
    lecteur.onload = () => {
      const url = typeof lecteur.result === 'string' ? lecteur.result : null;
      setPhotoApercu(url);
      setPhotoDonnees(url);
    };
    lecteur.readAsDataURL(fichier);
  }

  /** Étape 2 : la configuration du compte. */
  async function creerCompte(event: React.FormEvent) {
    event.preventDefault();
    if (password !== confirmation) {
      setError('Mots de passe invalides ou différents.');
      return;
    }
    if (turnstileRequired && turnstileTokenUsed) {
      setTurnstileToken('');
      setTurnstileTokenUsed(false);
      setTurnstileResetKey((value) => value + 1);
      setError('Nouvelle tentative : validez à nouveau la vérification anti-robot.');
      return;
    }
    if (turnstileRequired && !turnstileToken) {
      setError(MESSAGES.security_required);
      return;
    }
    setBusy('params');
    setError(null);
    try {
      // 1. Paramètres publics : sel et nombre d'itérations.
      const parameters = await fetchDerivationParameters(email);
      if (!parameters.ok) {
        setError(MESSAGES[parameters.error] ?? MESSAGES.unavailable);
        return;
      }
      if (parameters.parameters.scheme !== 'client-v1') {
        setError(MESSAGES.unavailable);
        return;
      }

      // 2. Le travail coûteux se fait dans ce navigateur ; le mot de passe ne
      //    quitte jamais l'appareil, seule la clé dérivée est envoyée.
      setBusy('deriving');
      const verifier = await deriveClientKey(password, parameters.parameters);

      setBusy('sending');
      if (turnstileRequired) setTurnstileTokenUsed(true);
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          displayName,
          email,
          ...(invitation ? { invitation } : {}),
          ...(photoDonnees ? { photo: photoDonnees } : {}),
          verifier,
          salt: parameters.parameters.salt,
          iterations: parameters.parameters.iterations,
          website,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        emailSent?: boolean;
        devVerificationUrl?: string;
        photoGardee?: boolean;
      };
      if (!response.ok) {
        setError(MESSAGES[payload.error ?? 'unavailable'] ?? 'Inscription refusée.');
        return;
      }
      setResult(
        payload.devVerificationUrl
          ? { mode: 'dev', url: payload.devVerificationUrl }
          : { mode: 'sent', photoPerdue: Boolean(photoDonnees) && payload.photoGardee !== true }
      );
    } catch {
      setError(MESSAGES.unavailable);
    } finally {
      setBusy(null);
    }
  }

  if (result) {
    return (
      <div>
        <div className="banner ok" role="status">
          <span>
            Compte créé. Confirmez votre adresse e-mail pour activer l’accès : le lien est valable 24 heures.
          </span>
        </div>
        {result.mode === 'dev' && (
          <div className="banner warn mt16">
            <span>
              Mode développement : aucun e-mail n’est envoyé. Lien de confirmation à ouvrir manuellement —{' '}
              <a href={result.url}>confirmer mon adresse</a>.
            </span>
          </div>
        )}
        {result.mode === 'sent' && result.photoPerdue && (
          <div className="banner warn mt16" role="status">
            <span>
              Votre photo n’a pas pu être enregistrée : vous pourrez l’ajouter depuis votre profil, une
              fois connecté.
            </span>
          </div>
        )}
        <p className="small mt16" style={{ textAlign: 'center' }}>
          <Link href="/connexion">Aller à la connexion</Link>
        </p>
      </div>
    );
  }

  if (step === 1) {
    return (
      <>
        <h1>Créer mon compte</h1>
        <p>
          Entrez l’adresse e-mail utilisée lors de votre achat, c’est celui sur lequel vous avez reçu le message
          de succès de votre achat.
        </p>
        <form onSubmit={verifierEmail} noValidate>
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
            id="davar-turnstile-signup-check"
          />
          {error && (
            <div className="banner err" role="alert">
              <span>{error}</span>
            </div>
          )}
          <label htmlFor="signup-email">Adresse e-mail d’achat</label>
          <input
            id="signup-email"
            className="inp"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="vous@exemple.com"
          />
          <button type="submit" disabled={busy !== null}>
            {busy === 'checking' ? 'Vérification…' : 'Vérifier mon e-mail'}
          </button>
          <p className="small" style={{ textAlign: 'center', marginTop: 14 }}>
            Déjà inscrit ? <Link href="/connexion">Se connecter</Link>
          </p>
        </form>
      </>
    );
  }

  return (
    <>
      <h1>Configurer mon compte</h1>
      <div className="banner ok" role="status">
        <span>
          E-mail reconnu.{' '}
          {formations > 0
            ? 'Vos formations seront ajoutées automatiquement à votre compte.'
            : 'Invitation valide — configurez votre accès.'}
        </span>
      </div>
      <form onSubmit={creerCompte} noValidate>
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
          id="davar-turnstile-signup"
        />
        {error && (
          <div className="banner err" role="alert">
            <span>{error}</span>
          </div>
        )}
        <label htmlFor="signup-email-locked">Adresse e-mail (verrouillée)</label>
        <input id="signup-email-locked" className="inp" value={email} disabled />
        <label htmlFor="signup-name">Nom complet (max 21 caractères)</label>
        <input
          id="signup-name"
          className="inp"
          type="text"
          autoComplete="name"
          required
          minLength={2}
          maxLength={21}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          placeholder="Tel qu’il apparaîtra sur vos certificats"
        />
        <label htmlFor="signup-password">Mot de passe</label>
        <input
          id="signup-password"
          className="inp"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="8 caractères minimum"
        />
        <label htmlFor="signup-confirm">Confirmer le mot de passe</label>
        <input
          id="signup-confirm"
          className="inp"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
        />
        <label>Photo de profil (facultatif)</label>
        <div className="row" style={{ gap: 10 }}>
          {photoApercu ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="photo-up" src={photoApercu} alt="" />
          ) : (
            <span className="avatar lg" style={{ background: 'rgba(255,255,255,.15)' }}>
              <Icon nom="camera" taille={20} />
            </span>
          )}
          <input
            id="suPhoto"
            className="inp"
            type="file"
            accept="image/*"
            style={{ flex: 1 }}
            onChange={choisirPhoto}
          />
        </div>
        <button type="submit" disabled={busy !== null}>
          {busy === 'params'
            ? 'Préparation…'
            : busy === 'deriving'
              ? 'Protection de votre mot de passe…'
              : busy === 'sending'
                ? 'Création…'
                : 'Créer mon compte'}
        </button>
        <p className="small" style={{ textAlign: 'center', marginTop: 14 }}>
          <Link href="/connexion">Retour à la connexion</Link>
        </p>
      </form>
    </>
  );
}

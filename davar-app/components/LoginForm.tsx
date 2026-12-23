'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { EmpreinteConnexion } from './EmpreinteConnexion';
import Link from 'next/link';
import { deriveClientKey, fetchDerivationParameters } from '@/lib/client/derive';
import { TurnstileWidget } from './TurnstileWidget';
import { routeApresConnexion } from '@/lib/role-route';

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'E-mail ou mot de passe incorrect.',
  invalid_input: 'Vérifiez l’adresse e-mail et le mot de passe saisis.',
  email_not_verified: 'Adresse e-mail non confirmée : ouvrez le lien de confirmation reçu.',
  account_suspended: 'Ce compte est suspendu. Contactez l’administration.',
  rate_limited: 'Trop de tentatives. Patientez quelques minutes avant de réessayer.',
  origin_refused: 'Requête refusée : origine non reconnue.',
  kdf_scheme_mismatch: 'Ce compte utilise un autre mode de protection. Rechargez la page et réessayez.',
  unavailable: 'Service momentanément indisponible. Réessayez plus tard.',
  not_configured: 'La connexion n’est pas encore configurée sur ce serveur.',
  bot_detected: 'Requête refusée.',
  security_challenge_failed: 'Vérification anti-robot échouée. Rechargez le contrôle et réessayez.',
  security_not_configured: 'La protection anti-robot n’est pas encore configurée sur ce serveur.',
  security_required: 'Validez la vérification anti-robot avant de continuer.',
  email_delivery_not_configured: 'L’envoi d’e-mails n’est pas encore configuré sur ce serveur.',
  origin_not_configured: 'Le lien public du campus n’est pas encore configuré sur ce serveur.',
  device_pairing_required:
    'Connexion refusée sur cet appareil non enregistré : aucune session ni nouvel emplacement n’a été créé. Pour l’ajouter, utilisez votre premier appareil déjà connecté afin de scanner son code QR. Si vous n’avez plus accès à un appareil déjà connecté, utilisez « Mot de passe oublié » : le nouveau mot de passe fermera les anciennes connexions.',
  device_limit_reached:
    'Connexion refusée : deux appareils sont déjà enregistrés. Révoquez l’autre appareil dans Paramètres > Appareils avant d’en ajouter un nouveau. Si vous n’avez plus accès à aucun appareil, utilisez « Mot de passe oublié » pour réinitialiser l’accès.',
};

type Step = 'idle' | 'deriving' | 'verifying';
type SecurityAction = 'login' | 'resend' | 'reset';
type ToastKind = 'ok' | 'err';
type AuthToast = { id: number; kind: ToastKind; message: string };

const MESSAGE_NOUVELLE_TENTATIVE = 'Nouvelle tentative : validez à nouveau la vérification anti-robot.';

export function LoginForm({
  turnstileSiteKey,
  turnstileRequired,
}: {
  turnstileSiteKey: string | null;
  turnstileRequired: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [website, setWebsite] = useState('');
  const [securityAction, setSecurityAction] = useState<SecurityAction>('login');
  const [securityToken, setSecurityToken] = useState('');
  const [securityTokenUsed, setSecurityTokenUsed] = useState(false);
  const [securityResetKey, setSecurityResetKey] = useState(0);
  const [step, setStep] = useState<Step>('idle');
  const [error, setError] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const [resendEnvoi, setResendEnvoi] = useState(false);
  const [oubliOuvert, setOubliOuvert] = useState(false);
  const [oubliEnvoi, setOubliEnvoi] = useState(false);
  const [toasts, setToasts] = useState<AuthToast[]>([]);

  const [notice, setNotice] = useState<string | null>(null);
  const busy = step !== 'idle';

  function afficherToast(message: string, kind: ToastKind = 'ok') {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((anciens) => [...anciens, { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((anciens) => anciens.filter((toast) => toast.id !== id));
    }, 5200);
  }

  /**
   * Un seul widget est actif dans ce formulaire. Changer d'action ou préparer
   * une nouvelle tentative est explicite : une réponse serveur ne réinitialise
   * jamais Turnstile toute seule.
   */
  function demarrerAction(action: SecurityAction) {
    setSecurityAction(action);
    setSecurityToken('');
    setSecurityTokenUsed(false);
    setSecurityResetKey((value) => value + 1);
  }

  function verificationPrete(action: SecurityAction, message: (value: string) => void): boolean {
    if (!turnstileRequired) return true;
    if (securityAction !== action) {
      demarrerAction(action);
      message(MESSAGE_NOUVELLE_TENTATIVE);
      return false;
    }
    if (securityTokenUsed) {
      demarrerAction(action);
      message(MESSAGE_NOUVELLE_TENTATIVE);
      return false;
    }
    if (!securityToken) {
      message(MESSAGES.security_required);
      return false;
    }
    return true;
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setUnverified(false);
    if (!verificationPrete('login', setError)) return;

    try {
      // 1. Paramètres publics du compte : le serveur indique le schéma de protection.
      const parameters = await fetchDerivationParameters(email);
      if (!parameters.ok) {
        setError(MESSAGES[parameters.error] ?? MESSAGES.unavailable);
        return;
      }

      // 2. Compte moderne : la dérivation coûteuse se fait ici, dans le navigateur.
      let payload: Record<string, unknown> = {
        email,
        website,
        turnstileToken: securityToken || undefined,
      };
      if (parameters.parameters.scheme === 'client-v1') {
        setStep('deriving');
        const verifier = await deriveClientKey(password, parameters.parameters);
        payload = { email, verifier, website, turnstileToken: securityToken || undefined };
      } else {
        // Compte hérité : le serveur procède au hachage (hôte à budget CPU suffisant).
        payload = { email, password, website, turnstileToken: securityToken || undefined };
      }

      setStep('verifying');
      // Le jeton est à usage unique : on le marque utilisé avant le réseau. Une
      // nouvelle tentative le remplacera explicitement, sans widget concurrent.
      if (turnstileRequired) setSecurityTokenUsed(true);
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string; role?: string };
      if (!response.ok) {
        // Important : pas de reset ici. Cela évite une nouvelle demande immédiate
        // après une validation réussie ni après un refus de session.
        setError(MESSAGES[result.error ?? 'unavailable'] ?? 'Connexion refusée.');
        setUnverified(result.error === 'email_not_verified');
        return;
      }
      router.replace(routeApresConnexion(result.role));
      router.refresh();
    } catch {
      setError(MESSAGES.unavailable);
    } finally {
      setStep('idle');
    }
  }

  async function resend() {
    setNotice(null);
    if (!verificationPrete('resend', setNotice)) return;
    setResendEnvoi(true);
    try {
      if (turnstileRequired) setSecurityTokenUsed(true);
      const response = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email,
          website,
          turnstileToken: securityToken || undefined,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        devVerificationUrl?: string;
        emailSent?: boolean;
        error?: string;
      };
      if (!response.ok) {
        setNotice(MESSAGES[payload.error ?? 'unavailable'] ?? 'Renvoi impossible pour le moment.');
        return;
      }
      if (payload.devVerificationUrl) setNotice(`Lien de développement : ${payload.devVerificationUrl}`);
      else if (payload.emailSent) setNotice('Un nouveau lien vient d’être envoyé.');
      else setNotice('Si un compte non confirmé existe pour cette adresse, un lien vient d’être envoyé.');
    } catch {
      setNotice('Renvoi impossible pour le moment.');
    } finally {
      setResendEnvoi(false);
    }
  }

  function ouvrirOubli() {
    setNotice(null);
    setError(null);
    setOubliOuvert(true);
    demarrerAction('reset');
  }

  function fermerOubli() {
    setOubliOuvert(false);
    demarrerAction('login');
  }

  async function envoyerLien() {
    if (!email.trim()) {
      afficherToast('Indiquez votre adresse e-mail.', 'err');
      return;
    }
    if (!verificationPrete('reset', (message) => afficherToast(message, 'err'))) return;
    setOubliEnvoi(true);
    try {
      if (turnstileRequired) setSecurityTokenUsed(true);
      const response = await fetch('/api/auth/mot-de-passe-oublie', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email,
          website,
          turnstileToken: securityToken || undefined,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        afficherToast(MESSAGES[payload.error ?? 'unavailable'] ?? MESSAGES.unavailable, 'err');
        return;
      }
      // Réponse volontairement neutre : elle ne révèle jamais si l'adresse existe.
      fermerOubli();
      afficherToast('Demande prise en compte. Si un compte correspond à cette adresse, un lien sera envoyé.', 'ok');
    } catch {
      afficherToast(MESSAGES.unavailable, 'err');
    } finally {
      setOubliEnvoi(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate>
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
      {securityAction !== 'reset' && (
        <TurnstileWidget
          key={securityAction}
          siteKey={turnstileSiteKey}
          onToken={setSecurityToken}
          resetKey={securityResetKey}
        />
      )}
      {error && <div className="banner err" role="alert"><span>{error}</span></div>}
      {notice && <div className="banner info"><span style={{ wordBreak: 'break-all' }}>{notice}</span></div>}
      <label htmlFor="login-email">E-mail</label>
      <input
        id="login-email"
        className="inp"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="vous@exemple.com"
      />
      <label htmlFor="login-password">Mot de passe</label>
      <input
        id="login-password"
        className="inp"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="••••••••"
      />
      <button type="submit" disabled={busy}>
        {step === 'deriving' ? 'Protection de votre mot de passe…' : step === 'verifying' ? 'Connexion…' : 'Se connecter'}
      </button>
      <EmpreinteConnexion />
      <div className="gl-links">
        <button type="button" className="gl-lien" onClick={ouvrirOubli}>
          Mot de passe oublié ?
        </button>
      </div>
      {unverified && (
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            if (turnstileRequired && securityAction !== 'resend') {
              setNotice(MESSAGES.security_required);
              demarrerAction('resend');
              return;
            }
            void resend();
          }}
          disabled={busy || resendEnvoi}
        >
          {resendEnvoi ? 'Envoi…' : 'Renvoyer le lien de confirmation'}
        </button>
      )}
      <p className="small" style={{ textAlign: 'center', marginTop: 14 }}>
        Pas de compte ? <Link href="/inscription">S’inscrire</Link>
      </p>

      {toasts.length > 0 && (
        <div className="toasts auth-toasts" aria-live="polite" aria-atomic="false">
          {toasts.map((toast) => (
            <div key={toast.id} className={`toast ${toast.kind}`} role="status">
              {toast.message}
            </div>
          ))}
        </div>
      )}

      {oubliOuvert && (
        <div className="modal-overlay">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="mot-de-passe-oublie-titre">
            <div className="modal-head">
              <h3 id="mot-de-passe-oublie-titre">Mot de passe oublié</h3>
              <button type="button" className="icon-btn" onClick={fermerOubli} aria-label="Fermer">
                ×
              </button>
            </div>
            <div className="modal-body">
              <div className="field">
                <label htmlFor="fgEmail">Votre adresse e-mail</label>
                <input
                  id="fgEmail"
                  className="inp"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="vous@exemple.com"
                />
              </div>
              <div className="hint">Un lien de réinitialisation vous sera envoyé par e-mail.</div>
              {securityAction === 'reset' && (
                <TurnstileWidget
                  key="reset"
                  siteKey={turnstileSiteKey}
                  onToken={setSecurityToken}
                  resetKey={securityResetKey}
                  id="davar-turnstile-password-reset"
                />
              )}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={fermerOubli}>
                Annuler
              </button>
              <button type="button" className="btn btn-primary" onClick={envoyerLien} disabled={oubliEnvoi}>
                {oubliEnvoi ? 'Envoi…' : 'Envoyer le lien'}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}

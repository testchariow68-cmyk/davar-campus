/**
 * Envoi d'e-mail — SERVEUR UNIQUEMENT, désactivé par défaut.
 *
 * Le fournisseur actuellement sélectionné est Google Apps Script : le relais
 * est déjà branché et reste le choix par défaut (`MAILER_KIND=apps_script`).
 * Le code passe par un sélecteur d’adaptateur : un relais HTTPS générique peut
 * être choisi plus tard pour migrer vers un service open source, gratuit ou
 * payant, sans réécrire les routes qui envoient les messages. Le fournisseur
 * choisi doit toutefois être configuré et recetté avant la bascule.
 *
 * Tant que rien n'est configuré, l'application REFUSE de créer un compte
 * réel hors développement : un compte non vérifiable serait inutilisable et la
 * confirmation d'e-mail est la preuve exigée pour rattacher un achat Chariow.
 *
 * Chaque envoi est compté (`email.sent`) pour protéger le quota du fournisseur
 * actif, quel qu'il soit.
 */
import { budgetFor, countOp, recordOpEvent, type Db } from './quota.ts';

export class MailerNotConfiguredError extends Error {
  constructor() {
    super("Envoi d'e-mail non configuré");
    this.name = 'MailerNotConfiguredError';
  }
}

export class MailQuotaReachedError extends Error {
  constructor() {
    super('Quota d’e-mails du jour atteint');
    this.name = 'MailQuotaReachedError';
  }
}

export type MailerKind = 'none' | 'apps_script' | 'http';

/** Apps Script est le défaut ; `http` désigne un relais d’adaptation choisi plus tard. */
export function mailerKind(): MailerKind {
  const declared = process.env.MAILER_KIND?.trim();
  if (declared === 'apps_script' || declared === 'http') return declared;
  return 'none';
}

function httpsUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export function mailerConfigured(): boolean {
  const kind = mailerKind();
  if (kind === 'apps_script') {
    const token = process.env.MAIL_APPS_SCRIPT_TOKEN?.trim();
    return Boolean(httpsUrl(process.env.MAIL_APPS_SCRIPT_URL) && token && token.length >= 16);
  }
  if (kind === 'http') {
    const token = process.env.MAILER_HTTP_TOKEN?.trim();
    return Boolean(httpsUrl(process.env.MAILER_HTTP_URL) && token && token.length >= 16);
  }
  return false;
}

export type OutgoingEmail = { to: string; subject: string; text: string };

/**
 * Apps Script répond en deux temps : le POST vers `/exec` exécute d'abord
 * `doPost`, puis `ContentService` renvoie une redirection (302) vers une URL
 * temporaire `script.googleusercontent.com` qui contient le résultat.
 *
 * Cette URL temporaire se lit avec GET. Si on lui renvoie le POST, Google
 * répond HTTP 405 — le POST initial a pourtant déjà été traité. On suit donc
 * la redirection à la main : POST vers `/exec`, puis GET vers sa cible. Les
 * redirections 307/308, qui demandent explicitement de conserver la méthode,
 * gardent le POST.
 */
async function posterVersAppsScript(url: string, corps: string, signal: AbortSignal): Promise<Response> {
  const entetes = { 'content-type': 'application/json' };
  let reponse = await fetch(url, {
    method: 'POST',
    headers: entetes,
    body: corps,
    redirect: 'manual',
    cache: 'no-store',
    signal,
  });

  for (let tentative = 0; tentative < 4; tentative += 1) {
    if (![301, 302, 303, 307, 308].includes(reponse.status)) return reponse;
    const cible = reponse.headers.get('location');
    if (!cible) return reponse;
    const conserverPost = reponse.status === 307 || reponse.status === 308;
    reponse = await fetch(new URL(cible, url).toString(), {
      method: conserverPost ? 'POST' : 'GET',
      ...(conserverPost ? { headers: entetes, body: corps } : {}),
      redirect: 'manual',
      cache: 'no-store',
      signal,
    });
  }
  return reponse;
}

async function sendViaAppsScript(message: OutgoingEmail): Promise<void> {
  const url = httpsUrl(process.env.MAIL_APPS_SCRIPT_URL)!;
  const token = process.env.MAIL_APPS_SCRIPT_TOKEN!.trim();
  const corps = JSON.stringify({
    secret: token,
    to: message.to,
    subject: message.subject,
    text: message.text,
  });
  const reponse = await posterVersAppsScript(url, corps, AbortSignal.timeout(10_000));
  const donnees = (await reponse.json().catch(() => ({}))) as {
    ok?: boolean;
    envoye?: boolean;
    message?: string;
  };
  // Le relais confirme l'envoi par `envoye` (ou le mot « envoyé »). Toute
  // autre réponse — y compris un 200 « actif » venu de doGet — est un échec :
  // mieux vaut le dire que faire croire qu'un e-mail est parti.
  const parti = donnees.envoye === true || donnees.message === 'envoyé';
  if (!reponse.ok || !parti) {
    const detail = typeof donnees.message === 'string' ? ` : ${donnees.message.slice(0, 120)}` : '';
    throw new Error(`Envoi refusé par le relais (${reponse.status}${detail})`);
  }
}

/**
 * Adaptateur HTTPS neutre pour une migration future. Le service choisi (open
 * source auto-hébergé, gratuit ou payant) doit exposer un petit relais qui
 * accepte `Authorization: Bearer …` et `{to, subject, text}`, puis confirmer
 * par `{ok:true}` ou `{envoye:true}`. Aucun fournisseur n'est sélectionné ici :
 * Apps Script reste le fournisseur actif tant que `MAILER_KIND` ne change pas.
 */
async function sendViaHttpAdapter(message: OutgoingEmail): Promise<void> {
  const url = httpsUrl(process.env.MAILER_HTTP_URL)!;
  const token = process.env.MAILER_HTTP_TOKEN!.trim();
  const reponse = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(message),
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  const donnees = (await reponse.json().catch(() => ({}))) as { ok?: boolean; envoye?: boolean; message?: string };
  const parti = donnees.ok === true || donnees.envoye === true;
  if (!reponse.ok || !parti) {
    const detail = typeof donnees.message === 'string' ? ` : ${donnees.message.slice(0, 120)}` : '';
    throw new Error(`Envoi refusé par l’adaptateur HTTPS (${reponse.status}${detail})`);
  }
}

/**
 * Envoie un e-mail en respectant le budget quotidien configuré.
 * `db` est optionnel : il ne sert qu'au journal d'opérations (aucune donnée
 * personnelle n'y est écrite).
 */
export async function sendEmail(message: OutgoingEmail, db?: Db): Promise<void> {
  if (!mailerConfigured()) throw new MailerNotConfiguredError();
  if (!countOp('email.sent')) {
    if (db) await recordOpEvent(db, 'email_refused');
    throw new MailQuotaReachedError();
  }
  const kind = mailerKind();
  if (kind === 'apps_script') await sendViaAppsScript(message);
  else if (kind === 'http') await sendViaHttpAdapter(message);
  else throw new MailerNotConfiguredError();
  if (db) await recordOpEvent(db, 'email_sent');
}

/** Budget quotidien restant, sans révéler la configuration du fournisseur. */
export function emailBudget(): { kind: MailerKind; configured: boolean; dailyLimit: number } {
  return { kind: mailerKind(), configured: mailerConfigured(), dailyLimit: budgetFor('email.sent').limit };
}

export async function sendVerificationEmail(
  input: { to: string; displayName: string; verifyUrl: string },
  db?: Db
): Promise<void> {
  await sendEmail(
    {
      to: input.to,
      subject: 'DAVAR Campus — confirmez votre adresse e-mail',
      text: [
        `Bonjour ${input.displayName},`,
        '',
        'Confirmez votre adresse e-mail pour activer votre accès au campus Davar Académie :',
        input.verifyUrl,
        '',
        'Ce lien est valable 24 heures et ne sert qu’une seule fois.',
        'Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.',
        '',
        'DAVAR Académie — Abidjan',
      ].join('\n'),
    },
    db
  );
}

/**
 * Information anti-abus sans lien ni jeton. Elle peut être envoyée à l’adresse
 * saisie lorsqu’aucun compte ne lui est lié ; l’appelant la protège par ses
 * propres compteurs par adresse et par origine, sans jamais recevoir de jeton
 * de récupération en retour.
 */
export async function sendUnknownPasswordResetNotice(to: string, db?: Db): Promise<void> {
  await sendEmail(
    {
      to,
      subject: 'Davar Académie — information sur une demande reçue',
      text: [
        'Bonjour,',
        '',
        'Une demande de réinitialisation a été reçue pour cette adresse.',
        'Aucun lien ni jeton de réinitialisation n’a été envoyé.',
        '',
        'Si vous n’êtes pas à l’origine de cette demande, vous pouvez ignorer ce message.',
        'Les demandes frauduleuses ou répétées peuvent être signalées et bloquées afin de protéger les personnes concernées.',
        '',
        'Davar Académie — Abidjan',
      ].join('\n'),
    },
    db
  );
}

/**
 * Liaison Next.js ↔ noyau d'authentification : cookies et session.
 * SERVEUR UNIQUEMENT. Les garde-fous HTTP purs (origine, entrées, liens)
 * vivent dans ./http pour rester testables sans Next.
 */
import { cookies } from 'next/headers';
import { openDb } from './turso';
import { hashToken, newToken, resolveSession, revokeSession, type Db, type SessionUser } from './auth-core';
import { isDevelopment } from './http';
import { flushCounters } from './quota.ts';
import { resoudreVueTest } from './vue-test-cookie';
import { SESSION_COOKIE_MAX_AGE_SECONDS } from '../session-policy.ts';

export { isDevelopment };

export const SESSION_COOKIE = 'davar_session';
export const DEVICE_COOKIE = 'davar_device';
const DEVICE_COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

/**
 * Identité opaque d'un navigateur/appareil. Le cookie brut reste dans le
 * navigateur ; seule son empreinte SHA-256 est associée à une session.
 * Cette identité sert à compter les appareils, pas à remplacer le jeton de
 * session ni à collecter une empreinte biométrique.
 */
export async function deviceHashForRequest(): Promise<string> {
  const jar = await cookies();
  let token = jar.get(DEVICE_COOKIE)?.value ?? '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    token = newToken(32);
    jar.set(DEVICE_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: !isDevelopment(),
      path: '/',
      maxAge: DEVICE_COOKIE_MAX_AGE_SECONDS,
    });
  }
  return hashToken(token);
}

/**
 * Secret servant de sel factice déterministe : il rend une adresse inconnue
 * indiscernable d'une adresse existante (anti-énumération des comptes).
 * Hors développement, aucune valeur de repli : mieux vaut refuser proprement.
 */
export function paramsSecret(): string | null {
  const secret = process.env.AUTH_PARAMS_SECRET?.trim();
  if (secret && secret.length >= 32) return secret;
  if (isDevelopment()) return 'secret-de-developpement-pour-le-sel-factice-non-secret';
  return null;
}
/**
 * Cookie de session persistant : HttpOnly, SameSite=Lax, Secure hors développement.
 * Le jeton stocké en base est son SHA-256 : le cookie est la seule copie brute.
 * `expiresAtMs` reste reçu pour garder l'API des routes de connexion stable ;
 * l'expiration navigateur est volontairement indépendante du premier délai de
 * session, car la base renouvelle la session lorsqu'elle est utilisée.
 */
export async function setSessionCookie(token: string, _expiresAtMs: number): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: !isDevelopment(),
    path: '/',
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
    expires: new Date(Date.now() + SESSION_COOKIE_MAX_AGE_SECONDS * 1000),
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: !isDevelopment(), path: '/', maxAge: 0 });
}

/**
 * Session courante.
 *   - `user`   : la personne EFFECTIVE — le compte de test quand une vue test est ouverte ;
 *   - `reel`   : la personne réellement connectée, toujours elle-même ;
 *   - `vueTest`: le compte de test affiché, ou null.
 * Les écrans du campus s'affichent avec `user` ; tout ce qui touche aux droits (Espace
 * Direction, actions réservées) lit `reel`, afin que le propriétaire « garde ses droits »
 * pendant une vue test, exactement comme le prototype le promettait.
 */
export type ActiveSession = {
  user: SessionUser;
  reel: SessionUser;
  vueTest: SessionUser | null;
  token: string;
  db: Db;
};

/** Session courante ou null. Aucune exception ne fuit vers la page appelante. */
export async function currentSession(): Promise<ActiveSession | null> {
  try {
    const jar = await cookies();
    const token = jar.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const db = await openDb();
    // Vidage des compteurs de quota accumulés (1 écriture Turso pour N requêtes).
    await flushCounters(db);
    const reel = await resolveSession(db, token);
    if (!reel) return null;
    // La vue test n'est résolue que pour le propriétaire : pour tout autre compte, le
    // cookie est ignoré — les comptes de test restent invisibles au reste du monde.
    const vueTest = await resoudreVueTest(db, reel);
    return { user: vueTest ?? reel, reel, vueTest, token, db };
  } catch {
    return null;
  }
}

export async function currentUser(): Promise<SessionUser | null> {
  return (await currentSession())?.user ?? null;
}

export async function logoutCurrentSession(): Promise<void> {
  try {
    const jar = await cookies();
    const token = jar.get(SESSION_COOKIE)?.value;
    if (token) {
      const db = await openDb();
      await revokeSession(db, token);
    }
  } finally {
    await clearSessionCookie();
  }
}

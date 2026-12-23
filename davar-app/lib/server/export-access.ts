/**
 * Déverrouillage court de l'espace Exports.
 *
 * Le mot de passe est demandé une seule fois à l'entrée. Le navigateur reçoit
 * ensuite un cookie HttpOnly signé, limité dans le temps ; les actions CSV et
 * factures peuvent donc rester ouvertes sans remettre un champ devant chaque
 * bouton.
 */
import { cookies } from 'next/headers';
import { isDevelopment } from './http.ts';

const COOKIE = 'davar_exports_unlocked';
const DUREE_MS = 30 * 60 * 1000;
const ENCODEUR = new TextEncoder();

function base64url(octets: ArrayBuffer | Uint8Array): string {
  const vue = octets instanceof Uint8Array ? octets : new Uint8Array(octets);
  let brut = '';
  for (const octet of vue) brut += String.fromCharCode(octet);
  const base64 = typeof globalThis.btoa === 'function'
    ? globalThis.btoa(brut)
    : (globalThis as unknown as { Buffer: { from(value: string, encoding: string): { toString(encoding: string): string } } }).Buffer.from(brut, 'binary').toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function octetsBase64url(valeur: string): Uint8Array<ArrayBuffer> | null {
  try {
    const base64 = valeur.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (valeur.length % 4)) % 4);
    if (typeof globalThis.atob === 'function') {
      const brut = globalThis.atob(base64);
      const octets = new Uint8Array(new ArrayBuffer(brut.length));
      for (let index = 0; index < brut.length; index += 1) octets[index] = brut.charCodeAt(index);
      return octets;
    }
    const decoded = (globalThis as unknown as { Buffer: { from(value: string, encoding: string): Uint8Array } }).Buffer.from(base64, 'base64');
    const octets = new Uint8Array(new ArrayBuffer(decoded.byteLength));
    octets.set(decoded);
    return octets;
  } catch {
    return null;
  }
}

async function cleHmac(): Promise<CryptoKey | null> {
  const secret = (process.env.AUTH_PARAMS_SECRET ?? '').trim();
  if (!secret) return null;
  return crypto.subtle.importKey('raw', ENCODEUR.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signature(userId: string, expiration: number): Promise<string | null> {
  const cle = await cleHmac();
  if (!cle) return null;
  const donnees = `${userId}.${expiration}`;
  return base64url(await crypto.subtle.sign('HMAC', cle, ENCODEUR.encode(donnees)));
}

/** Pose le cookie après une validation réussie. */
export async function ouvrirAccesExports(userId: string, maintenant = Date.now()): Promise<boolean> {
  const expiration = maintenant + DUREE_MS;
  const signee = await signature(userId, expiration);
  if (!signee) return false;
  const jar = await cookies();
  jar.set(COOKIE, `${userId}.${expiration}.${signee}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: !isDevelopment(),
    path: '/',
    maxAge: Math.floor(DUREE_MS / 1000),
  });
  return true;
}

/** Vérifie le cookie pour la personne réelle connectée. */
export async function accesExportsValide(userId: string, maintenant = Date.now()): Promise<boolean> {
  const brut = (await cookies()).get(COOKIE)?.value ?? '';
  const morceaux = brut.split('.');
  if (morceaux.length !== 3 || morceaux[0] !== userId) return false;
  const expiration = Number(morceaux[1]);
  if (!Number.isSafeInteger(expiration) || expiration <= maintenant) return false;
  const cle = await cleHmac();
  const signatureReelle = octetsBase64url(morceaux[2]);
  if (!cle || !signatureReelle) return false;
  return crypto.subtle.verify('HMAC', cle, signatureReelle, ENCODEUR.encode(`${userId}.${expiration}`));
}

export async function fermerAccesExports(): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: !isDevelopment(), path: '/', maxAge: 0 });
}

/**
 * Cloudflare Access optionnel pour le seul périmètre staff.
 *
 * Rien n'est exigé tant que `CF_ACCESS_TEAM_DOMAIN` et `CF_ACCESS_AUD` sont
 * absents : le campus étudiant reste public côté edge et garde son auth DAVAR.
 * Si l'opérateur active les deux réglages, le JWT `Cf-Access-Jwt-Assertion` est
 * vérifié ici avec les clés publiques Access, sans Turso, Durable Object ni
 * appel par requête après mise en cache des JWK.
 */

type AccessJwk = JsonWebKey & { kid?: string; alg?: string; use?: string };
type AccessClaims = {
  aud?: string | string[];
  exp?: number;
  iat?: number;
  sub?: string;
  email?: string;
};

type AccessResult =
  | { required: false; ok: true }
  | { required: true; ok: true; email?: string }
  | { required: true; ok: false; reason: 'not_configured' | 'missing' | 'malformed' | 'expired' | 'audience' | 'signature' | 'unavailable' };

type Fetcher = typeof fetch;
const encoder = new TextEncoder();
const CACHE_MS = 5 * 60_000;
let keyCache: { expiresAt: number; keys: AccessJwk[] } | null = null;

function setting(name: string): string {
  return (process.env[name] ?? '').trim();
}

function accessSettings(): { team: string; audience: string } {
  return { team: setting('CF_ACCESS_TEAM_DOMAIN'), audience: setting('CF_ACCESS_AUD') };
}

/** Access est une option de défense staff, jamais une barrière étudiante. */
export function staffAccessConfigured(): boolean {
  const { team, audience } = accessSettings();
  return Boolean(team || audience);
}

function certsUrl(): string | null {
  const { team } = accessSettings();
  try {
    const url = new URL(team.startsWith('https://') ? team : `https://${team}`);
    if (url.protocol !== 'https:' || !url.hostname) return null;
    url.pathname = '/cdn-cgi/access/certs';
    url.search = '';
    return url.toString();
  } catch {
    return null;
  }
}

function decodePart(part: string): Uint8Array | null {
  try {
    const normalized = part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4);
    const binary = atob(normalized);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

function decodeJson<T>(part: string): T | null {
  const bytes = decodePart(part);
  if (!bytes) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    return null;
  }
}

async function readKeys(fetcher: Fetcher, now: number, force = false): Promise<AccessJwk[] | null> {
  if (!force && keyCache && keyCache.expiresAt > now) return keyCache.keys;
  const url = certsUrl();
  if (!url) return null;
  try {
    const response = await fetcher(url, { headers: { accept: 'application/json' } });
    if (!response.ok) return null;
    const payload = (await response.json()) as { keys?: unknown };
    const keys = Array.isArray(payload.keys)
      ? payload.keys.filter((key): key is AccessJwk => Boolean(key && typeof key === 'object' && (key as AccessJwk).kty === 'RSA'))
      : [];
    if (keys.length === 0) return null;
    keyCache = { expiresAt: now + CACHE_MS, keys };
    return keys;
  } catch {
    return null;
  }
}

function audienceMatches(value: AccessClaims['aud'], expected: string): boolean {
  return Array.isArray(value) ? value.includes(expected) : value === expected;
}

async function verifyWithKeys(
  signingInput: string,
  signature: Uint8Array,
  header: { kid?: string; alg?: string },
  keys: AccessJwk[]
): Promise<boolean> {
  if (header.alg !== 'RS256') return false;
  const candidates = header.kid ? keys.filter((key) => key.kid === header.kid) : keys;
  for (const jwk of candidates) {
    try {
      const key = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      if (
        await crypto.subtle.verify(
          'RSASSA-PKCS1-v1_5',
          key,
          signature as unknown as BufferSource,
          encoder.encode(signingInput)
        )
      )
        return true;
    } catch {
      // Une clé invalide n'autorise jamais la requête ; on essaie seulement la suivante.
    }
  }
  return false;
}

/**
 * Vérifie une assertion Access. Cette fonction est purement edge et accepte un
 * fetcher injectable pour une recette sans réseau.
 */
export async function verifyStaffAccess(
  request: Request,
  fetcher: Fetcher = globalThis.fetch,
  now = Date.now()
): Promise<AccessResult> {
  const { team, audience } = accessSettings();
  if (!team && !audience) return { required: false, ok: true };
  if (!team || !audience || !certsUrl()) return { required: true, ok: false, reason: 'not_configured' };

  const assertion = request.headers.get('Cf-Access-Jwt-Assertion')?.trim() ?? '';
  const parts = assertion.split('.');
  if (!assertion) return { required: true, ok: false, reason: 'missing' };
  if (parts.length !== 3 || parts.some((part) => part.length === 0 || part.length > 16_384)) {
    return { required: true, ok: false, reason: 'malformed' };
  }

  const header = decodeJson<{ alg?: string; kid?: string }>(parts[0]);
  const claims = decodeJson<AccessClaims>(parts[1]);
  const signature = decodePart(parts[2]);
  if (!header || !claims || !signature) return { required: true, ok: false, reason: 'malformed' };
  if (!audienceMatches(claims.aud, audience)) return { required: true, ok: false, reason: 'audience' };
  if (!Number.isFinite(claims.exp) || Number(claims.exp) <= Math.floor(now / 1000)) {
    return { required: true, ok: false, reason: 'expired' };
  }
  if (claims.iat !== undefined && (!Number.isFinite(claims.iat) || Number(claims.iat) > Math.floor(now / 1000) + 60)) {
    return { required: true, ok: false, reason: 'malformed' };
  }
  if ((!claims.sub || claims.sub.length > 256) && (!claims.email || claims.email.length > 320)) {
    return { required: true, ok: false, reason: 'malformed' };
  }

  let keys = await readKeys(fetcher, now);
  if (!keys) return { required: true, ok: false, reason: 'unavailable' };
  let valid = await verifyWithKeys(`${parts[0]}.${parts[1]}`, signature, header, keys);
  if (!valid) {
    // Une rotation de clé peut arriver pendant le cache : un seul refresh, puis
    // refus. Cela reste limité au périmètre staff et ne touche pas Turso.
    keys = await readKeys(fetcher, now, true);
    valid = keys ? await verifyWithKeys(`${parts[0]}.${parts[1]}`, signature, header, keys) : false;
  }
  if (!valid) return { required: true, ok: false, reason: 'signature' };
  return { required: true, ok: true, email: claims.email };
}

/** Recette locale : oublie les JWK en mémoire, aucun effet Cloudflare distant. */
export function resetStaffAccessKeyCache(): void {
  keyCache = null;
}

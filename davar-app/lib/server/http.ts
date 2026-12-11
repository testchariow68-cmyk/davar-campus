/**
 * Garde-fous HTTP — SERVEUR UNIQUEMENT, sans dépendance à Next ni à la base.
 * Ce module est volontairement autonome pour être testable directement
 * (`npm test`) et réutilisable sous Node comme sous Workers.
 */

export function isDevelopment(): boolean {
  const env = process.env.APP_ENV;
  if (env === 'development' || env === 'staging' || env === 'production') return env === 'development';
  return process.env.NODE_ENV !== 'production';
}

export function jsonNoStore(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Refuse toute requête modifiante dont l'origine déclarée ne correspond pas à
 * l'hôte servi (protection CSRF, en complément du cookie SameSite=Lax).
 * L'absence d'en-tête Origin est un refus.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const candidates = [request.headers.get('host'), request.headers.get('x-forwarded-host')]
    .flatMap((value) => (value ? value.split(',') : []))
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (candidates.includes(originHost)) return true;
  // Aperçu de développement : l'hôte transmis peut être réécrit par le proxy.
  // Tolérance strictement limitée au développement, jamais en staging/production.
  return isDevelopment() && originHost.endsWith('.e2b.app');
}

export function clientIp(request: Request): string {
  const direct = request.headers.get('cf-connecting-ip');
  if (direct) return direct.trim();
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'unknown';
}

/**
 * Origine à utiliser dans les liens envoyés par e-mail. Hors développement,
 * `APP_PUBLIC_ORIGIN` est obligatoire : sans elle, l'appelant doit échouer en
 * mode fermé plutôt que de fabriquer un lien approximatif.
 */
export function linkOrigin(request: Request): string | null {
  const configured = publicOrigin();
  if (configured) return configured;
  if (!isDevelopment()) return null;
  const declared = request.headers.get('origin');
  if (declared) {
    try {
      const url = new URL(declared);
      if (url.protocol === 'http:' || url.protocol === 'https:') return url.origin;
    } catch {
      /* origine illisible : on retombe sur l'URL de la requête */
    }
  }
  try {
    return new URL(request.url).origin;
  } catch {
    return null;
  }
}

/** Origine publique configurée pour les liens d'e-mail (jamais déduite du client). */
export function publicOrigin(): string | null {
  const configured = process.env.APP_PUBLIC_ORIGIN?.trim();
  if (!configured) return null;
  try {
    const url = new URL(configured);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    if (!isDevelopment() && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Lit un corps sans jamais dépasser la taille annoncée, y compris pour un
 * client chunked sans `Content-Length`. Renvoie null si le flux est trop gros
 * ou interrompu, et un tableau vide pour un corps absent.
 */
export async function readBoundedBytes(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      length += value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** Lecture texte bornée, construite sur la même garde de flux. */
export async function readBoundedText(request: Request, maxBytes: number): Promise<string | null> {
  const bytes = await readBoundedBytes(request, maxBytes);
  if (bytes === null) return null;
  return new TextDecoder().decode(bytes);
}

/** Corps JSON borné (1 Mio max) ; renvoie null si absent, trop gros ou invalide. */
export async function readJsonBody(
  request: Request,
  maxBytes = 1_048_576
): Promise<Record<string, unknown> | null> {
  try {
    const raw = await readBoundedText(request, maxBytes);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Adresse d'appel à Groq.
 *
 * Groq refuse les appels qui proviennent d'un centre de données — c'est une
 * politique de lutte anti-fraude, documentée et indépendante de la validité de la
 * clé : un serveur, un VPN ou un Worker Cloudflare reçoit
 * « Access denied. Please check your network settings. » alors que la clé est
 * bonne. Depuis le navigateur d'une connexion résidentielle, la même clé répond.
 *
 * La parade, quand on appelle depuis un serveur : passer par une passerelle
 * (Cloudflare AI Gateway, gratuite). On la déclare une seule fois :
 *
 *     GROQ_BASE_URL=https://gateway.ai.cloudflare.com/v1/<id-compte>/<id-passerelle>/groq
 *
 * Sans cette variable, rien ne change : on appelle l'API officielle.
 */
export function urlGroq(chemin: string): string {
  const base = (process.env.GROQ_BASE_URL ?? '').trim().replace(/\/+$/, '');
  return base ? `${base}/${chemin}` : `https://api.groq.com/openai/v1/${chemin}`;
}

/**
 * Garde de bord sans base — couche de protection des quotas.
 *
 * Cette fenêtre est volontairement locale à l'instance Worker : elle ne promet
 * pas une limitation globale distribuée et ne remplace ni WAF ni les rate limits
 * Turso. Elle sert à couper rapidement les rafales d'authentification et de
 * checkout avant d'ouvrir une connexion base ou un fournisseur de paiement.
 * Aucun compteur n'est écrit dans Turso et aucun appel externe n'est effectué.
 */

type Compteur = { windowStartedAt: number; attempts: number };
export type EdgeRateLimitResult = { allowed: boolean; retryAfterSeconds: number; attempts: number; limit: number };

const WINDOW_MS = 60_000;
const DEFAULT_LIMIT = 60;
const MAX_BUCKETS = 4096;
const buckets = new Map<string, Compteur>();

function configuredLimit(): number {
  const parsed = Number(process.env.EDGE_SENSITIVE_REQUESTS_PER_MINUTE);
  return Number.isInteger(parsed) && parsed >= 10 && parsed <= 10_000 ? parsed : DEFAULT_LIMIT;
}

function addressOf(request: Request): string {
  const cloudflare = request.headers.get('cf-connecting-ip')?.trim();
  if (cloudflare) return cloudflare;
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || 'unknown';
}

/** Routes où une rafale doit être coupée avant d'aller vers Turso. */
export function isQuotaSensitivePath(pathname: string): boolean {
  return pathname.startsWith('/api/auth/') || pathname === '/api/payments/checkout';
}

/**
 * Limitation mémoire, sans dépense de quota. Une instance neuve recommence à
 * zéro ; les protections durables restent celles des routes et de la base.
 */
export function edgeRateLimit(request: Request, now = Date.now()): EdgeRateLimitResult {
  const limit = configuredLimit();
  const key = addressOf(request);
  const current = buckets.get(key);
  let entry: Compteur;
  if (!current || now - current.windowStartedAt >= WINDOW_MS) {
    entry = { windowStartedAt: now, attempts: 0 };
  } else {
    entry = current;
  }
  entry.attempts += 1;
  buckets.set(key, entry);

  if (buckets.size > MAX_BUCKETS) {
    const supprimer = Math.ceil(MAX_BUCKETS / 8);
    for (const oldKey of buckets.keys()) {
      buckets.delete(oldKey);
      if (buckets.size <= MAX_BUCKETS - supprimer) break;
    }
  }

  const allowed = entry.attempts <= limit;
  return {
    allowed,
    retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((entry.windowStartedAt + WINDOW_MS - now) / 1000)),
    attempts: entry.attempts,
    limit,
  };
}

/** Réinitialisation isolée pour la recette locale ; aucun effet distant. */
export function resetEdgeRateLimits(): void {
  buckets.clear();
}

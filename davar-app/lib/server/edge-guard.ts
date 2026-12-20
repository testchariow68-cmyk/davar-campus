/**
 * Garde de bord sans base — couche de protection des quotas.
 *
 * Cette fenêtre est volontairement locale à l'instance Worker : elle ne promet
 * pas une limitation globale distribuée et ne remplace ni WAF ni les rate limits
 * Turso. Elle sert à couper rapidement les rafales d'authentification, de
 * checkout, d'IA, d'administration staff et de webhooks avant d'ouvrir une
 * connexion base ou un fournisseur externe.
 * Aucun compteur n'est écrit dans Turso et aucun appel externe n'est effectué.
 */

type Compteur = { windowStartedAt: number; attempts: number };
export type EdgeRateLimitResult = { allowed: boolean; retryAfterSeconds: number; attempts: number; limit: number };

type ClasseLimite = 'auth' | 'payment' | 'ai' | 'staff' | 'webhook';
const WINDOW_MS = 60_000;
const DEFAULT_LIMITS: Record<ClasseLimite, number> = { auth: 60, payment: 30, ai: 20, staff: 120, webhook: 30 };
const MAX_BUCKETS = 4096;
const buckets = new Map<string, Compteur>();

function configuredLimit(classe: ClasseLimite): number {
  const variable =
    classe === 'auth'
      ? 'EDGE_AUTH_REQUESTS_PER_MINUTE'
      : classe === 'payment'
        ? 'EDGE_PAYMENT_REQUESTS_PER_MINUTE'
        : classe === 'ai'
          ? 'EDGE_AI_REQUESTS_PER_MINUTE'
          : classe === 'staff'
            ? 'EDGE_STAFF_REQUESTS_PER_MINUTE'
            : 'EDGE_WEBHOOK_REQUESTS_PER_MINUTE';
  const parsed = Number(process.env[variable]);
  return Number.isInteger(parsed) && parsed >= 5 && parsed <= 10_000 ? parsed : DEFAULT_LIMITS[classe];
}

function addressOf(request: Request): string {
  const cloudflare = request.headers.get('cf-connecting-ip')?.trim();
  if (cloudflare && cloudflare.length <= 128) return cloudflare;
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded && forwarded.length <= 128 ? forwarded : 'unknown';
}

function classePourPath(pathname: string): ClasseLimite | null {
  if (pathname.startsWith('/api/auth/')) return 'auth';
  if (pathname === '/api/payments/checkout' || pathname.startsWith('/campus/checkout/')) return 'payment';
  if (pathname === '/api/campus/assistant' || pathname === '/api/campus/transcrire') return 'ai';
  if (pathname === '/direction' || pathname.startsWith('/direction/') || pathname.startsWith('/api/direction/')) return 'staff';
  if (
    pathname === '/api/chariow/pulse' ||
    pathname === '/api/flutterwave/webhook' ||
    pathname === '/api/fedapay/webhook'
  )
    return 'webhook';
  return null;
}

/** Routes où une rafale doit être coupée avant d'aller vers Turso ou un fournisseur. */
export function isQuotaSensitivePath(pathname: string): boolean {
  return classePourPath(pathname) !== null;
}

/**
 * Plafond annoncé du corps, vérifiable avant que Next ne lise le flux. Un client
 * chunked est recontrôlé par la route ; cette garde traite les rafales triviales
 * sans allouer le corps dans le Worker.
 */
export function declaredBodyLimitForPath(pathname: string): number | null {
  if (pathname === '/api/campus/transcrire') return 8 * 1024 * 1024;
  if (pathname === '/api/campus/assistant') return 64 * 1024;
  if (
    pathname === '/api/chariow/pulse' ||
    pathname === '/api/flutterwave/webhook' ||
    pathname === '/api/fedapay/webhook'
  )
    return 64 * 1024;
  if (pathname.startsWith('/api/auth/') || pathname === '/api/payments/checkout') return 1 * 1024 * 1024;
  return null;
}

/**
 * Limitation mémoire, sans dépense de quota. Une instance neuve recommence à
 * zéro ; les protections durables restent celles des routes et de la base.
 * La clé est groupée par famille : un bot ne peut pas contourner le plafond
 * d'authentification en alternant login, reset et renvoi de confirmation.
 */
export function edgeRateLimit(request: Request, now = Date.now()): EdgeRateLimitResult {
  const classe = classePourPath(new URL(request.url).pathname) ?? 'auth';
  const limit = configuredLimit(classe);
  const key = `${classe}:${addressOf(request)}`;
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

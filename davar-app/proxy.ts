import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { declaredBodyLimitForPath, edgeRateLimit, isQuotaSensitivePath } from '@/lib/server/edge-guard';
import { verifyStaffAccess } from '@/lib/server/staff-access';
import { SESSION_COOKIE_MAX_AGE_SECONDS } from '@/lib/session-policy';

const edgeSecurityHeaders = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(self), microphone=(self), geolocation=(), payment=(self)',
  'x-robots-tag': 'noindex, nofollow, noarchive',
};

/**
 * Garde de bord à coût nul.
 *
 * - les routes privées gardent un refus sans cookie avant d'ouvrir Turso ;
 * - les rafales d'authentification, checkout, assistant et transcription sont
 *   coupées en mémoire avant le code de route ;
 * - les routes conservent leurs propres contrôles de session, d'origine,
 *   Turnstile et de rôle.
 *
 * Ce n'est pas une barrière pour le campus étudiant : si Access est configuré,
 * son assertion n'est demandée que sur `/direction` et `/api/direction`.
 */
export default async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  const bodyLimit = declaredBodyLimitForPath(pathname);
  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (bodyLimit !== null && Number.isFinite(declaredLength) && declaredLength > bodyLimit) {
    return NextResponse.json(
      { error: 'payload_too_large' },
      { status: 413, headers: edgeSecurityHeaders }
    );
  }

  // Le seau mémoire doit couper avant toute vérification Access : celle-ci
  // peut devoir relire les clés JWK Cloudflare et ne doit pas devenir un
  // multiplicateur de coût pour une rafale non authentifiée.
  if (isQuotaSensitivePath(pathname)) {
    const result = edgeRateLimit(request);
    if (!result.allowed) {
      return NextResponse.json(
        { error: 'rate_limited' },
        {
          status: 429,
          headers: {
            ...edgeSecurityHeaders,
            'retry-after': String(result.retryAfterSeconds),
            'x-ratelimit-limit': String(result.limit),
            'x-ratelimit-remaining': '0',
          },
        }
      );
    }
  }

  const staffPath = pathname === '/direction' || pathname.startsWith('/direction/') || pathname.startsWith('/api/direction/');
  if (staffPath) {
    const access = await verifyStaffAccess(request);
    if (!access.ok) {
      return NextResponse.json(
        { error: 'staff_access_required' },
        { status: 403, headers: edgeSecurityHeaders }
      );
    }
  }

  // Le proxy ne remplace pas currentSession() dans les layouts/routes : il ne
  // fait qu'éviter une requête base pour un visiteur manifestement anonyme.
  // L'ancien `/campus/checkout/<id>` ne demande plus de session : il ne fait
  // que rediriger vers la page publique `/achat/<id>`.
  const protege =
    (pathname.startsWith('/campus') && !pathname.startsWith('/campus/checkout/')) ||
    pathname.startsWith('/direction');
  if (protege) {
    const hasSessionCookie = Boolean(request.cookies.get('davar_session')?.value);
    if (!hasSessionCookie) {
      const destination = request.nextUrl.clone();
      destination.pathname = '/connexion';
      destination.search = '';
      return NextResponse.redirect(destination, {
        status: 307,
        headers: edgeSecurityHeaders,
      });
    }
  }

  const response = NextResponse.next();
  const sessionToken = request.cookies.get('davar_session')?.value;
  if (sessionToken) {
    // Prolonge le cookie à chaque requête authentifiée. Sans cela, la base
    // pourrait renouveler la session alors que le navigateur supprimerait
    // encore le cookie à la date de la toute première connexion.
    response.cookies.set('davar_session', sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: request.nextUrl.protocol === 'https:',
      path: '/',
      maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
      expires: new Date(Date.now() + SESSION_COOKIE_MAX_AGE_SECONDS * 1000),
    });
  }
  return response;
}

export const config = {
  matcher: [
    '/api/auth/:path*',
    '/api/payments/checkout',
    '/api/campus/assistant',
    '/api/campus/transcrire',
    '/api/chariow/pulse',
    '/api/flutterwave/webhook',
    '/api/fedapay/webhook',
    '/api/direction/:path*',
    '/campus/checkout/:path*',
    '/campus/:path*',
    '/direction/:path*',
  ],
};

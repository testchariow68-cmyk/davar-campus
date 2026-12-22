import type { NextConfig } from 'next';

const coreSecurityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(), payment=(self)' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
];

const privateNoStore = { key: 'Cache-Control', value: 'private, no-store, max-age=0' };
const privateRobots = { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' };

const nextConfig: NextConfig = {
  // Autorise l'aperçu en direct (preview) en plus de localhost.
  allowedDevOrigins: ['*.e2b.app'],

  /**
   * En-têtes déterministes : aucun appel Worker, Turso ou Durable Object.
   * Les pages personnalisées et les routes qui portent un droit ne peuvent pas
   * être mises en cache par erreur par un CDN ou un navigateur. Les réponses
   * publiques, notamment `/api/apparence`, conservent leurs propres TTL.
   */
  async headers() {
    return [
      { source: '/:path*', headers: coreSecurityHeaders },
      ...[
        '/achat/:path*',
        '/campus/:path*',
        '/direction/:path*',
        '/api/auth/:path*',
        '/api/campus/:path*',
        '/api/direction/:path*',
        '/api/payments/:path*',
        '/api/internal/:path*',
        '/api/chariow/:path*',
        '/api/flutterwave/:path*',
        '/api/fedapay/:path*',
        '/api/transfert/:path*',
      ].map((source) => ({ source, headers: [privateNoStore, privateRobots] })),
      {
        source: '/api/campus/ressource/:path*',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      {
        source: '/api/campus/piste/:path*',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
    ];
  },
};

export default nextConfig;

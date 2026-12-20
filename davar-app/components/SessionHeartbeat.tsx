'use client';

import { useEffect } from 'react';

/**
 * Maintient le cookie synchronisé quand l'application reste ouverte sur une
 * page sans navigation. La validation et le renouvellement réels restent dans
 * `currentSession()` côté serveur ; ce composant ne reçoit ni jeton ni donnée
 * personnelle.
 */
const HEARTBEAT_MS = 12 * 60 * 60 * 1000;

export function SessionHeartbeat() {
  useEffect(() => {
    let stopped = false;

    const refresh = () => {
      if (stopped || document.visibilityState === 'hidden') return;
      void fetch('/api/auth/session', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'cache-control': 'no-cache' },
      }).catch(() => {
        // Le prochain heartbeat ou la prochaine requête reprendra la main.
      });
    };

    refresh();
    const timer = window.setInterval(refresh, HEARTBEAT_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return null;
}

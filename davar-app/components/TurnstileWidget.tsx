'use client';

import { useEffect, useRef } from 'react';

type TurnstileApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
      theme?: 'light' | 'dark' | 'auto';
    }
  ) => string | number;
  remove?: (widgetId: string | number) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/**
 * Widget explicite : aucun jeton n'est fabriqué côté navigateur. Le serveur
 * reverifie le jeton auprès de Cloudflare avant de traiter l'action.
 */
export function TurnstileWidget({
  siteKey,
  onToken,
  resetKey = 0,
  id = 'davar-turnstile',
}: {
  siteKey: string | null;
  onToken: (token: string) => void;
  resetKey?: number;
  id?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | number | null>(null);
  const tokenHandler = useRef(onToken);
  tokenHandler.current = onToken;

  useEffect(() => {
    if (!siteKey || !container.current) return undefined;
    let cancelled = false;

    const render = () => {
      if (cancelled || !container.current || !window.turnstile || widgetId.current !== null) return;
      widgetId.current = window.turnstile.render(container.current, {
        sitekey: siteKey,
        callback: (token) => tokenHandler.current(token),
        'expired-callback': () => tokenHandler.current(''),
        'error-callback': () => tokenHandler.current(''),
        theme: 'light',
      });
    };

    const scriptId = 'davar-turnstile-script';
    const existing = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (window.turnstile) {
      render();
    } else if (existing) {
      existing.addEventListener('load', render, { once: true });
    } else {
      const script = document.createElement('script');
      script.id = scriptId;
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.addEventListener('load', render, { once: true });
      document.head.appendChild(script);
    }

    return () => {
      cancelled = true;
      if (widgetId.current !== null && window.turnstile?.remove) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
      tokenHandler.current('');
    };
  }, [siteKey, resetKey]);

  if (!siteKey) return null;
  return <div id={id} ref={container} aria-label="Vérification anti-robot" />;
}

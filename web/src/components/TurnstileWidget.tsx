'use client';

import { useEffect, useRef } from 'react';

type TurnstileRenderOptions = {
  sitekey: string;
  callback: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => void;
};

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, options: TurnstileRenderOptions) => string;
      reset: (id: string) => void;
      remove: (id: string) => void;
    };
  }
}

export function TurnstileWidget({
  siteKey,
  onToken,
  onExpire,
  onError,
}: {
  siteKey: string;
  onToken: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);

  useEffect(() => {
    let cancelado = false;

    const pintar = () => {
      if (cancelado || !caja.current || !window.turnstile || widgetId.current) return;
      widgetId.current = window.turnstile.render(caja.current, {
        sitekey: siteKey,
        callback: onToken,
        'expired-callback': () => onExpire?.(),
        'error-callback': () => onError?.(),
      });
    };

    if (window.turnstile) {
      pintar();
    } else {
      const existente = document.querySelector('script[data-turnstile]');
      if (!existente) {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.dataset.turnstile = '1';
        script.onload = pintar;
        document.head.appendChild(script);
      } else {
        existente.addEventListener('load', pintar);
      }
    }

    return () => {
      cancelado = true;
      if (widgetId.current && window.turnstile) {
        window.turnstile.remove(widgetId.current);
        widgetId.current = null;
      }
    };
  }, [siteKey, onToken, onExpire, onError]);

  return <div ref={caja} data-testid="turnstileEncuesta" className="flex justify-center" />;
}

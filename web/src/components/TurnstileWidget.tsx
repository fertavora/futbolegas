'use client';

import { useEffect, useRef } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, options: { sitekey: string; callback: (token: string) => void }) => string;
      reset: (id: string) => void;
      remove: (id: string) => void;
    };
  }
}

export function TurnstileWidget({
  siteKey,
  onToken,
}: {
  siteKey: string;
  onToken: (token: string) => void;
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
  }, [siteKey, onToken]);

  return <div ref={caja} data-testid="turnstileEncuesta" className="flex justify-center" />;
}

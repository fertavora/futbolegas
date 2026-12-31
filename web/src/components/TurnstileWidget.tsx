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

const ESPERA_CARGA_MS = 12000;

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
    let avisado = false;

    const fallar = () => {
      if (cancelado || avisado) return;
      avisado = true;
      onError?.();
    };

    const pintar = () => {
      if (cancelado || !caja.current || widgetId.current) return;
      if (!window.turnstile) {
        fallar();
        return;
      }
      widgetId.current = window.turnstile.render(caja.current, {
        sitekey: siteKey,
        callback: onToken,
        'expired-callback': () => onExpire?.(),
        'error-callback': () => onError?.(),
      });
    };

    const espera = window.setTimeout(() => {
      if (!widgetId.current) fallar();
    }, ESPERA_CARGA_MS);

    if (window.turnstile) {
      pintar();
    } else {
      const existente = document.querySelector('script[data-turnstile]');
      const estado = existente instanceof HTMLScriptElement ? existente.dataset.turnstileEstado : undefined;
      if (existente && estado !== 'cargando') existente.remove();
      const pendiente = document.querySelector('script[data-turnstile]');
      if (!pendiente) {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.dataset.turnstile = '1';
        script.dataset.turnstileEstado = 'cargando';
        script.onload = () => {
          script.dataset.turnstileEstado = 'listo';
          pintar();
        };
        script.onerror = () => {
          script.remove();
          fallar();
        };
        document.head.appendChild(script);
      } else {
        pendiente.addEventListener('load', pintar);
        pendiente.addEventListener('error', fallar);
      }
    }

    return () => {
      cancelado = true;
      window.clearTimeout(espera);
      if (widgetId.current && window.turnstile) {
        window.turnstile.remove(widgetId.current);
        widgetId.current = null;
      }
    };
  }, [siteKey, onToken, onExpire, onError]);

  return <div ref={caja} data-testid="turnstileEncuesta" className="flex justify-center" />;
}

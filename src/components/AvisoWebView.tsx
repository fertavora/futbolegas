'use client';

import { useEffect, useState } from 'react';
import { esNavegadorIntegrado } from '@/lib/deteccionPush';

export function AvisoWebView() {
  const [visible, setVisible] = useState(false);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    setVisible(esNavegadorIntegrado({
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      maxTouchPoints: navigator.maxTouchPoints ?? 0,
    }));
  }, []);

  if (!visible) return null;

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      // El aviso sigue visible aunque el navegador integrado bloquee el portapapeles.
    }
    setCopiado(true);
  };

  return (
    <div
      data-testid="avisoWebView"
      role="status"
      className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-50"
    >
      <p>Google no permite iniciar sesión desde WhatsApp. Abre este enlace en Safari o Chrome</p>
      <button
        type="button"
        data-testid="botonCopiarEnlace"
        onClick={() => void copiar()}
        className="mt-3 min-h-12 w-full rounded-md border border-amber-800 bg-white px-3 text-sm font-medium text-amber-950 dark:bg-amber-900 dark:text-amber-50"
      >
        Copiar enlace
      </button>
      {copiado ? (
        <p data-testid="enlaceCopiado" className="mt-2 text-center text-xs">Enlace copiado</p>
      ) : null}
    </div>
  );
}

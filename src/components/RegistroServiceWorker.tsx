'use client';

import { useEffect } from 'react';

export default function RegistroServiceWorker() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').then((registro) => {
      console.info(`[push] service worker registrado scope=${registro.scope}`);
    }).catch((error: unknown) => {
      const nombre = error instanceof Error ? error.name : 'Error';
      console.info(`[push] service worker no registrado (${nombre})`);
    });
  }, []);
  return null;
}

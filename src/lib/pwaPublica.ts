// Rutas estáticas de la PWA. No llevan secretos. En QA hay que dejarlas
// fuera del basic auth de Caddy: la app instalada en iOS puede no conservarlo.
export const RUTAS_PWA_PUBLICAS = [
  '/manifest.webmanifest',
  '/sw.js',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/badge-96.png',
  '/icons/badge-72.png',
] as const;

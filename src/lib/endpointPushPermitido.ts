// Servicios que de verdad entregan Web Push. Cualquier otro host haría que
// el servidor hiciera un POST a una URL elegida por el jugador.
const HOSTS_EXACTOS = new Set([
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
]);

// El punto forma parte del sufijo. Así notpush.apple.com y
// web.push.apple.com.attacker.com no coinciden con .push.apple.com.
const SUFIJOS_HOST = [
  '.push.apple.com',
  '.notify.windows.com',
];

export const MENSAJE_ENDPOINT_NO_PERMITIDO = 'El endpoint no es un servicio de notificaciones permitido';

function hostDeServicioPush(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(host)) return false;
  if (host.startsWith('.') || host.endsWith('.') || host.includes('..')) return false;
  const etiquetas = host.split('.');
  const etiquetaRota = etiquetas.some((etiqueta) => (
    etiqueta.length === 0
    || etiqueta.length > 63
    || etiqueta.startsWith('-')
    || etiqueta.endsWith('-')
  ));
  if (etiquetaRota) return false;
  if (HOSTS_EXACTOS.has(host)) return true;
  return SUFIJOS_HOST.some((sufijo) => host.endsWith(sufijo) && host.length > sufijo.length);
}

export function endpointPushPermitido(value: string): boolean {
  const limpio = value.trim();
  if (!limpio) return false;
  let url: URL;
  try {
    url = new URL(limpio);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  // En https el puerto 443 (también escrito :443) queda vacío. Cualquier otro se rechaza.
  if (url.port !== '') return false;
  return hostDeServicioPush(url.hostname);
}

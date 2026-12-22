import { endpointPushPermitido, MENSAJE_ENDPOINT_NO_PERMITIDO } from '@/lib/endpointPushPermitido';

const CLAVE = /^[A-Za-z0-9_-]{8,200}$/;

export type SuscripcionRecibida = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

export function endpointPushValido(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    if (url.protocol === 'https:') return true;
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    return url.protocol === 'http:' && local;
  } catch {
    return false;
  }
}

function endpointTexto(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const endpoint = (body as { endpoint?: unknown }).endpoint;
  if (typeof endpoint !== 'string') return null;
  const limpio = endpoint.trim();
  return limpio.length > 0 ? limpio : null;
}

export function errorAltaSuscripcion(body: unknown): string {
  const endpoint = endpointTexto(body);
  if (endpoint !== null && !endpointPushPermitido(endpoint)) return MENSAJE_ENDPOINT_NO_PERMITIDO;
  return 'Datos no válidos';
}

export function leerSuscripcionPush(body: unknown): SuscripcionRecibida | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  const endpoint = typeof record.endpoint === 'string' ? record.endpoint.trim() : '';
  const keys = record.keys && typeof record.keys === 'object'
    ? record.keys as Record<string, unknown>
    : null;
  const p256dh = typeof keys?.p256dh === 'string'
    ? keys.p256dh.trim()
    : typeof record.p256dh === 'string' ? record.p256dh.trim() : '';
  const auth = typeof keys?.auth === 'string'
    ? keys.auth.trim()
    : typeof record.auth === 'string' ? record.auth.trim() : '';
  if (!endpointPushPermitido(endpoint) || !CLAVE.test(p256dh) || !CLAVE.test(auth)) return null;
  return { endpoint, p256dh, auth };
}

// El borrado no llama al endpoint. Sigue aceptando cualquier https (y el
// http de localhost) para poder quitar filas antiguas que ya no pasarían la lista.
export function leerEndpointPush(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const endpoint = (body as { endpoint?: unknown }).endpoint;
  if (typeof endpoint !== 'string') return null;
  const limpio = endpoint.trim();
  return endpointPushValido(limpio) ? limpio : null;
}

import { endpointCorto } from '@/lib/pushLog';

export function clavePublicaABuffer(base64: string): Uint8Array {
  const limpio = base64.trim().replace(/=+$/, '');
  const padding = '='.repeat((4 - (limpio.length % 4)) % 4);
  const normal = (limpio + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normal);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export async function leerClavePublicaVapid(): Promise<string | null> {
  const response = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('clave');
  const body = await response.json() as { publicKey?: unknown };
  return typeof body.publicKey === 'string' && body.publicKey.trim() ? body.publicKey.trim() : null;
}

export async function notificacionesActivasEnEsteNavegador(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  try {
    const registro = await Promise.race([
      navigator.serviceWorker.getRegistration('/'),
      new Promise<undefined>((resolve) => {
        window.setTimeout(() => resolve(undefined), 1500);
      }),
    ]);
    if (!registro) return false;
    const sub = await registro.pushManager.getSubscription();
    return Boolean(sub);
  } catch {
    return false;
  }
}

export async function guardarSuscripcion(sub: PushSubscription): Promise<void> {
  const json = sub.toJSON();
  const response = await fetch('/api/push/subscriptions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
  });
  const corto = endpointCorto(json.endpoint ?? '');
  console.info(`[push] POST suscripción status=${response.status} endpoint=${corto}`);
  if (!response.ok) throw new Error('guardar');
}

export async function borrarSuscripcion(endpoint: string): Promise<void> {
  const response = await fetch('/api/push/subscriptions', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  });
  console.info(`[push] DELETE suscripción status=${response.status} endpoint=${endpointCorto(endpoint)}`);
  if (!response.ok) throw new Error('borrar');
}

import { endpointPushPermitido } from '@/lib/endpointPushPermitido';
import { endpointCaducado, type MensajePush, type SuscripcionDestino } from '@/lib/pushMensajes';
import { detalleSeguro, endpointCorto } from '@/lib/pushLog';

export type ApiWebPush = {
  setVapidDetails: (subject: string, publicKey: string, privateKey: string) => void;
  sendNotification: (
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options?: { TTL?: number; timeout?: number },
  ) => Promise<{ statusCode: number }>;
};

export type ClavesVapid = {
  publicKey: string;
  privateKey: string;
  subject: string;
};

const TIMEOUT_PUSH_MS = 10_000;
const ICONO_NOTIFICACION = '/icons/icon-192.png';
const BADGE_NOTIFICACION = '/icons/badge-96.png';

function recursoNotificacion(valor: string | undefined, defecto: string): string {
  if (typeof valor !== 'string') return defecto;
  const ruta = valor.trim();
  if (ruta.startsWith('/') && !ruta.startsWith('//')) return ruta;
  return defecto;
}

function statusCode(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const status = (error as { statusCode?: unknown }).statusCode;
  return typeof status === 'number' ? status : null;
}

// El envío real pasa sendNotification y setVapidDetails importados por nombre
// desde web-push. El test inyecta un doble para comprobar que se llama.
export async function entregarNotificaciones(
  api: ApiWebPush,
  config: ClavesVapid,
  suscripciones: SuscripcionDestino[],
  mensaje: MensajePush,
  borrar: (endpoints: string[]) => Promise<void>,
  log: { info: (mensaje: string) => void; error: (mensaje: string) => void },
): Promise<{ enviados: number; fallos: number }> {
  if (suscripciones.length === 0) return { enviados: 0, fallos: 0 };

  const destino: SuscripcionDestino[] = [];
  for (const sub of suscripciones) {
    if (endpointPushPermitido(sub.endpoint)) {
      destino.push(sub);
      continue;
    }
    log.info(`envío omitido: endpoint no permitido endpoint=${endpointCorto(sub.endpoint)}`);
  }
  if (destino.length === 0) return { enviados: 0, fallos: 0 };

  try {
    api.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  } catch (error) {
    log.error(`envío omitido: VAPID no válido (${detalleSeguro(error)})`);
    return { enviados: 0, fallos: destino.length };
  }

  const payload = JSON.stringify({
    title: mensaje.title,
    body: mensaje.body,
    url: mensaje.url,
    icon: recursoNotificacion(mensaje.icon, ICONO_NOTIFICACION),
    badge: recursoNotificacion(mensaje.badge, BADGE_NOTIFICACION),
  });
  const caducadas: string[] = [];
  let enviados = 0;
  let fallos = 0;

  // web-push@4 manda el POST con https.request de Node. Ese cliente no sigue
  // redirecciones: un 3xx se rechaza y no se abre el Location, así que un
  // servicio de la lista no puede reenviar el aviso a otro host.
  await Promise.all(destino.map(async (sub) => {
    const corto = endpointCorto(sub.endpoint);
    try {
      const resultado = await api.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        { TTL: 60 * 60, timeout: TIMEOUT_PUSH_MS },
      );
      log.info(`enviado status=${resultado.statusCode} endpoint=${corto}`);
      enviados += 1;
    } catch (error) {
      const status = statusCode(error);
      if (status !== null && endpointCaducado(status)) {
        caducadas.push(sub.endpoint);
        log.info(`suscripción caducada status=${status} endpoint=${corto}; se borra`);
        return;
      }
      fallos += 1;
      log.error(`no entregado status=${status ?? 'sin-status'} endpoint=${corto} (${detalleSeguro(error)})`);
    }
  }));

  if (caducadas.length > 0) {
    await borrar(caducadas);
    log.info(`borradas caducadas=${caducadas.length}`);
  }
  return { enviados, fallos };
}

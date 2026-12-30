import { createHmac } from 'node:crypto';
import dayjs from '@/lib/dayjsConfig';
import { LEAGUE_TIMEZONE } from '@/lib/dateUtils';
import { hrefGrupo, slugGrupoValido } from '@/lib/grupo';

// `partidos.fecha` is wall-clock time in Europe/Madrid, stored as timestamptz
// in a UTC session. The clock fields are the league time; any Z or offset on
// the way out must not shift them. See dateUtils.ts.
const OFFSET_RELOJ = /(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/i;
const TIMEOUT_MS = 2500;

export type AvisoPartidoCreado = {
  event: 'partido_creado';
  partido: { id: number; fecha: string };
  mensaje: string;
  url: string;
};

function valorEnv(nombre: string): string | undefined {
  const valor = process.env[nombre]?.trim();
  return valor ? valor : undefined;
}

function relojLiga(fecha: string) {
  try {
    const naive = fecha.trim().replace(OFFSET_RELOJ, '').replace(' ', 'T');
    const instante = dayjs.tz(naive, LEAGUE_TIMEZONE);
    return instante.isValid() ? instante : null;
  } catch {
    return null;
  }
}

export function fechaIsoMadrid(fecha: string): string | null {
  const instante = relojLiga(fecha);
  if (!instante) return null;
  return instante.format('YYYY-MM-DDTHH:mm:ssZ');
}

export type RelojLiga = {
  dia: string;
  diaMes: string;
  hora: string;
  fechaCorta: string;
  minutoClave: string;
};

export function textoRelojLiga(fecha: string): RelojLiga | null {
  const instante = relojLiga(fecha);
  if (!instante) return null;
  return {
    dia: instante.locale('es').format('dddd'),
    diaMes: instante.format('D'),
    hora: instante.format('HH:mm'),
    fechaCorta: instante.format('DD/MM'),
    minutoClave: instante.format('YYYY-MM-DDTHH:mm'),
  };
}

export function mismaHoraLiga(a: string, b: string): boolean {
  const una = textoRelojLiga(a);
  const otra = textoRelojLiga(b);
  if (!una || !otra) return false;
  return una.minutoClave === otra.minutoClave;
}

/** Horas de pared en Europe/Madrid. Un partido sigue siendo reciente si su
 * instante no es anterior a la misma hora de hace `dias` días. Se restan días
 * de calendario, no 24 h × N: el cambio de hora no adelanta ni retrasa el corte. */
export function fechaDentroDePlazo(fecha: string, ahora: string, dias = 7): boolean {
  const instante = relojLiga(fecha);
  const referencia = relojLiga(ahora);
  if (!instante || !referencia || !Number.isInteger(dias) || dias < 0) return false;
  const limiteTexto = dayjs.utc(referencia.format('YYYY-MM-DDTHH:mm:ss'))
    .subtract(dias, 'day')
    .format('YYYY-MM-DDTHH:mm:ss');
  const limite = dayjs.tz(limiteTexto, LEAGUE_TIMEZONE);
  return limite.isValid() && !instante.isBefore(limite);
}

export function urlProximoPartido(appPublicUrl: string, slug?: string | null): string | null {
  const base = appPublicUrl.trim().replace(/\/+$/, '');
  if (!base) return null;
  if (slugGrupoValido(slug)) {
    return `${base}${hrefGrupo(slug, '/proximoPartido')}`;
  }
  return `${base}/proximoPartido`;
}

export function formatearMensajePartido(fecha: string, url: string): string | null {
  const reloj = textoRelojLiga(fecha);
  if (!reloj) return null;
  return `El ${reloj.dia} ${reloj.fechaCorta} a las ${reloj.hora} hay partido. Apúntate aquí: ${url}`;
}

export function construirAvisoPartidoCreado(
  partido: { id: number; fecha: string },
  appPublicUrl: string,
  slug?: string | null,
): AvisoPartidoCreado | null {
  if (!Number.isInteger(partido.id)) return null;
  const url = urlProximoPartido(appPublicUrl, slug);
  if (!url) return null;
  const fecha = fechaIsoMadrid(partido.fecha);
  const mensaje = formatearMensajePartido(partido.fecha, url);
  if (!fecha || !mensaje) return null;
  return {
    event: 'partido_creado',
    partido: { id: partido.id, fecha },
    mensaje,
    url,
  };
}

export function firmarCuerpo(body: string, secret: string): string {
  const hex = createHmac('sha256', secret).update(body, 'utf8').digest('hex');
  return `sha256=${hex}`;
}

export function partidoCreadoDesdeInsert(data: unknown): { id: number; fecha: string } | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const fila = data[0];
  if (!fila || typeof fila !== 'object') return null;
  const id = (fila as { id?: unknown }).id;
  const fecha = (fila as { fecha?: unknown }).fecha;
  let idNumero = NaN;
  if (typeof id === 'number') idNumero = id;
  else if (typeof id === 'string' && /^\d+$/.test(id)) idNumero = Number(id);
  if (!Number.isInteger(idNumero) || typeof fecha !== 'string' || !fecha.trim()) return null;
  return { id: idNumero, fecha };
}

export async function notificarPartidoCreado(partido: { id: number; fecha: string }, slug?: string | null): Promise<void> {
  const webhookUrl = valorEnv('NOTIFY_WEBHOOK_URL');
  if (!webhookUrl) return;

  const secret = valorEnv('NOTIFY_WEBHOOK_SECRET');
  const appPublicUrl = valorEnv('APP_PUBLIC_URL');
  if (!secret || !appPublicUrl) {
    console.error('Notificación de partido omitida: falta configuración');
    return;
  }

  if (!webhookUrl.startsWith('http://') && !webhookUrl.startsWith('https://')) {
    console.error('Notificación de partido omitida: la URL del webhook no es http(s)');
    return;
  }

  const aviso = construirAvisoPartidoCreado(partido, appPublicUrl, slug);
  if (!aviso) {
    console.error('Notificación de partido omitida: no se pudo preparar el mensaje');
    return;
  }

  const body = JSON.stringify(aviso);
  const timestamp = String(Math.floor(Date.now() / 1000));

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Litoral-Signature': firmarCuerpo(body, secret),
        'X-Litoral-Timestamp': timestamp,
      },
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await response.body?.cancel().catch(() => undefined);
    if (response.status < 200 || response.status >= 300) {
      console.error(`Notificación de partido no entregada (estado ${response.status})`);
    }
  } catch (error) {
    const nombre = error instanceof Error ? error.name : 'Error';
    console.error(`Notificación de partido falló (${nombre})`);
  }
}

import { fechaDentroDePlazo, textoRelojLiga } from '@/lib/notificaciones';

export type MensajePush = {
  title: string;
  body: string;
  url: string;
  icon?: string;
  badge?: string;
};

export type SuscripcionDestino = {
  endpoint: string;
  p256dh: string;
  auth: string;
  jugadorId: number | null;
  userId: string;
  esAdmin: boolean;
};

export type EventoPush =
  | { tipo: 'partido_creado' }
  | { tipo: 'cambio_hora' }
  | { tipo: 'resultado_guardado' }
  | { tipo: 'partido_cancelado'; apuntados: number[] }
  | { tipo: 'baja'; apuntados: number[]; jugadorBajaId: number; userIdBaja: string | null }
  | { tipo: 'alta' }
  | { tipo: 'equipos_armados'; titulares: number[] }
  | { tipo: 'admin_concedido'; jugadorId: number; userId: string | null }
  | { tipo: 'titular_a_confirmar'; jugadorId: number; userId: string | null };

/** No hay un número de jugadores necesarios por partido: cada baja cuenta como una. */
export const JUGADORES_QUE_FALTAN_POR_BAJA = 1;

export function fraseFaltan(cantidad: number): string {
  if (cantidad === 1) return 'Falta 1 jugador';
  return `Faltan ${cantidad} jugadores`;
}

export function endpointCaducado(status: number): boolean {
  return status === 404 || status === 410;
}

function entero(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return null;
}

export function filasPush(data: unknown): SuscripcionDestino[] {
  if (!Array.isArray(data)) return [];
  const filas: SuscripcionDestino[] = [];
  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const endpoint = typeof row.endpoint === 'string' ? row.endpoint : '';
    const p256dh = typeof row.p256dh === 'string' ? row.p256dh : '';
    const auth = typeof row.auth === 'string' ? row.auth : '';
    const userId = typeof row.user_id === 'string' ? row.user_id : '';
    if (!endpoint || !p256dh || !auth || !userId) continue;
    const jugadorId = entero(row.jugador_id);
    filas.push({
      endpoint,
      p256dh,
      auth,
      userId,
      jugadorId,
      esAdmin: row.es_admin === true,
    });
  }
  return filas;
}

function unicos(subs: SuscripcionDestino[]): SuscripcionDestino[] {
  const vistos = new Set<string>();
  const salida: SuscripcionDestino[] = [];
  for (const sub of subs) {
    if (vistos.has(sub.endpoint)) continue;
    vistos.add(sub.endpoint);
    salida.push(sub);
  }
  return salida;
}

export function suscripcionesDestino(evento: EventoPush, subs: SuscripcionDestino[]): SuscripcionDestino[] {
  if (evento.tipo === 'alta') return [];
  if (evento.tipo === 'equipos_armados') {
    const titulares = new Set(evento.titulares);
    return unicos(subs.filter((sub) => sub.jugadorId !== null && titulares.has(sub.jugadorId)));
  }
  if (
    evento.tipo === 'partido_creado'
    || evento.tipo === 'cambio_hora'
    || evento.tipo === 'resultado_guardado'
  ) {
    return unicos(subs.filter((sub) => sub.jugadorId !== null));
  }
  if (evento.tipo === 'partido_cancelado') {
    const apuntados = new Set(evento.apuntados);
    return unicos(subs.filter((sub) => sub.jugadorId !== null && apuntados.has(sub.jugadorId)));
  }
  if (evento.tipo === 'admin_concedido' || evento.tipo === 'titular_a_confirmar') {
    const userId = evento.userId;
    return unicos(subs.filter((sub) => {
      if (sub.jugadorId !== null && sub.jugadorId === evento.jugadorId) return true;
      return Boolean(userId) && sub.userId === userId;
    }));
  }
  // La baja de un titular avisa a quien aún no se ha apuntado, para que pueda
  // ocupar el hueco: todos los jugadores con ficha y los admins, menos quien se va.
  return unicos(subs.filter((sub) => {
    if (sub.jugadorId === evento.jugadorBajaId) return false;
    if (evento.userIdBaja && sub.userId === evento.userIdBaja) return false;
    if (sub.esAdmin) return true;
    return sub.jugadorId !== null;
  }));
}

export function fechaTexto(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

/** Ids leídos de alineaciones antes de borrar el partido. Con ON DELETE
 * CASCADE esas filas ya no están después del DELETE. */
export function idsApuntados(
  filas: readonly { jugador_id?: unknown }[] | null | undefined,
): number[] {
  if (!filas) return [];
  return filas
    .map((fila) => fila.jugador_id)
    .filter((jugadorId): jugadorId is number => Number.isInteger(jugadorId));
}

/** Solo al pasar de no-admin a admin. Revocar o repetir el alta no avisa. */
export function debeAvisarAdminConcedido(antes: boolean, ahora: boolean): boolean {
  return antes !== true && ahora === true;
}

export function mensajeAdminConcedido(): MensajePush {
  return {
    title: 'Permisos de administrador',
    body: 'Ahora tienes acceso a Administración en LB Fútbol.',
    url: '/administracion',
  };
}

export function mensajeNotificacionPrueba(): MensajePush {
  return {
    title: 'Litoral Beach: notificación de prueba',
    body: 'Si ves esto, te avisaremos de los partidos',
    url: '/',
  };
}

export function mensajePartidoCreado(fecha: string): MensajePush | null {
  const reloj = textoRelojLiga(fecha);
  if (!reloj) return null;
  return {
    title: 'Nuevo partido',
    body: `El ${reloj.dia} ${reloj.fechaCorta} a las ${reloj.hora} hay partido.`,
    url: '/proximoPartido',
  };
}

export function mensajeCambioHora(fechaNueva: string, partidoId: number): MensajePush | null {
  const reloj = textoRelojLiga(fechaNueva);
  if (!reloj || !Number.isInteger(partidoId)) return null;
  return {
    title: 'Cambio en el partido',
    body: `El partido ha cambiado a ${reloj.dia} ${reloj.diaMes} a las ${reloj.hora}`,
    url: '/proximoPartido',
  };
}

export function mensajePartidoCancelado(fecha: string): MensajePush | null {
  const reloj = textoRelojLiga(fecha);
  if (!reloj) return null;
  return {
    title: 'Partido cancelado',
    body: `Se ha cancelado el partido del ${reloj.dia} ${reloj.fechaCorta} a las ${reloj.hora}.`,
    url: '/proximoPartido',
  };
}

/** Primer guardado de un partido que aún no tiene más de 7 días. Un 0 ya
 * cuenta como resultado; solo `null` en los dos marcadores es «sin resultado». */
export function debeNotificarResultado(
  goles1: unknown,
  goles2: unknown,
  fecha: string | null,
  ahora: string,
): boolean {
  if (goles1 !== null || goles2 !== null || !fecha) return false;
  return fechaDentroDePlazo(fecha, ahora);
}

/** Nombre de un equipo embebido por PostgREST: objeto, o array de una fila. */
export function nombreDeEquipo(valor: unknown): string {
  const fila = Array.isArray(valor) ? valor[0] : valor;
  if (!fila || typeof fila !== 'object') return '';
  const nombre = (fila as { nombre?: unknown }).nombre;
  return typeof nombre === 'string' ? nombre.trim() : '';
}

export function mensajeResultadoPartido(datos: {
  fecha: string;
  partidoId: number;
  equipo1: string;
  equipo2: string;
  goles1: number;
  goles2: number;
}): MensajePush | null {
  const reloj = textoRelojLiga(datos.fecha);
  const equipo1 = typeof datos.equipo1 === 'string' ? datos.equipo1.trim() : '';
  const equipo2 = typeof datos.equipo2 === 'string' ? datos.equipo2.trim() : '';
  if (
    !reloj
    || !Number.isInteger(datos.partidoId)
    || !Number.isInteger(datos.goles1)
    || datos.goles1 < 0
    || !Number.isInteger(datos.goles2)
    || datos.goles2 < 0
  ) return null;
  const cuando = `${reloj.dia} ${reloj.fechaCorta}`;
  const body = equipo1 && equipo2
    ? `${equipo1} ${datos.goles1} - ${datos.goles2} ${equipo2} (${cuando})`
    : `Partido del ${cuando}: ${datos.goles1} - ${datos.goles2}`;
  return {
    title: 'Resultado del partido',
    body,
    url: `/partidoDetalle/${datos.partidoId}`,
  };
}

export function mensajeEquiposArmados(nombre: string, fecha: string): MensajePush | null {
  const reloj = textoRelojLiga(fecha);
  const lado = nombre.trim();
  if (!reloj || !lado) return null;
  return {
    title: 'Equipos armados',
    body: `Juegas en ${lado} · ${reloj.dia} ${reloj.fechaCorta}, ${reloj.hora}`,
    url: '/proximoPartido',
  };
}

export function mensajeTitularAConfirmar(fecha: string): MensajePush | null {
  const reloj = textoRelojLiga(fecha);
  if (!reloj) return null;
  return {
    title: 'Has pasado a titular',
    body: `Confirma si puedes jugar el ${reloj.dia} ${reloj.fechaCorta} a las ${reloj.hora}.`,
    url: '/proximoPartido',
  };
}

export function mensajeBaja(
  nombre: string,
  fecha: string,
  partidoId: number,
  faltan = JUGADORES_QUE_FALTAN_POR_BAJA,
): MensajePush | null {
  const reloj = textoRelojLiga(fecha);
  const limpio = nombre.trim();
  if (!reloj || !limpio || !Number.isInteger(partidoId) || faltan < 1) return null;
  return {
    title: 'Baja en el partido',
    body: `Baja de ${limpio} para el partido del ${reloj.dia} ${reloj.hora}. ${fraseFaltan(faltan)}`,
    url: `/partidoDetalle/${partidoId}`,
  };
}

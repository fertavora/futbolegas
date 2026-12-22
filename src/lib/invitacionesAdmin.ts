import dayjs from '@/lib/dayjsConfig';

export const TEXTO_ENLACE_NO_RECUPERABLE = 'Este enlace ya no se puede recuperar. Genera otro para copiarlo.';
export const NOTA_COPIAR_ENLACE = 'El enlace solo puede copiarse al crearla';

/** El token en claro solo vive en memoria, justo después de generarlo. */
export function enlaceCopiable(url: string | undefined): boolean {
  return typeof url === 'string' && url.length > 0;
}
export const EVENTO_PENDIENTES = 'lb-pendientes';

export type JugadorInvitacion = {
  id: number;
  nombre: string;
};

export type InvitacionPendiente = {
  id: string;
  expires_at: string;
  jugador: JugadorInvitacion | null;
};

export function etiquetaJugadorInvitacion(nombre: string | null | undefined): string {
  const limpio = nombre?.trim();
  return limpio ? limpio : 'Jugador nuevo';
}

/** Estado de una invitación aún vigente. La fecha es la de caducidad, en hora local de la liga. */
export function textoEstadoInvitacion(expiresAt: string, ahora: Date = new Date()): string {
  const caduca = dayjs(expiresAt);
  if (!caduca.isValid()) return 'Pendiente';
  const dias = caduca.startOf('day').diff(dayjs(ahora).startOf('day'), 'day');
  if (dias <= 0) return 'Pendiente · caduca hoy';
  if (dias === 1) return 'Pendiente · caduca mañana';
  return `Pendiente · caduca el ${caduca.format('D MMM YYYY')}`;
}

export function normalizarInvitacionPendiente(value: unknown): InvitacionPendiente | null {
  if (!value || typeof value !== 'object') return null;
  const fila = value as { id?: unknown; expires_at?: unknown; jugador?: unknown };
  if (typeof fila.id !== 'string' || !fila.id) return null;
  if (typeof fila.expires_at !== 'string' || !fila.expires_at) return null;
  if (fila.jugador == null) return { id: fila.id, expires_at: fila.expires_at, jugador: null };
  const jugador = uno(fila.jugador);
  if (!jugador || typeof jugador.id !== 'number' || !Number.isInteger(jugador.id) || typeof jugador.nombre !== 'string') {
    return null;
  }
  return {
    id: fila.id,
    expires_at: fila.expires_at,
    jugador: { id: jugador.id, nombre: jugador.nombre },
  };
}

function uno(value: unknown): { id?: unknown; nombre?: unknown } | null {
  if (Array.isArray(value)) {
    const primero = value[0];
    return primero && typeof primero === 'object' ? primero as { id?: unknown; nombre?: unknown } : null;
  }
  if (value && typeof value === 'object') return value as { id?: unknown; nombre?: unknown };
  return null;
}

export function avisarPendientes() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(EVENTO_PENDIENTES));
}

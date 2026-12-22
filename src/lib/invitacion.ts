export const COOKIE_INVITACION = 'lb_invitacion';
export const INVITACION_DIAS = 7;
const TOKEN_RE = /^[A-Za-z0-9_-]{43,128}$/;

export function tokenInvitacionValido(valor: unknown): valor is string {
  return typeof valor === 'string' && TOKEN_RE.test(valor);
}

export function opcionesCookieInvitacion(maxAge: number) {
  return {
    httpOnly: true as const,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  };
}

export type EstadoInvitacion =
  | { estado: 'valida_personalizada'; jugador: { nombre: string; dorsal: number } }
  | { estado: 'valida_generica' }
  | { estado: 'caducada' }
  | { estado: 'usada' }
  | { estado: 'invalida' };

export function leerEstadoInvitacion(data: unknown): EstadoInvitacion {
  if (!data || typeof data !== 'object') return { estado: 'invalida' };
  const estado = (data as { estado?: unknown }).estado;
  if (estado === 'valida_generica' || estado === 'caducada' || estado === 'usada' || estado === 'invalida') {
    return { estado };
  }
  if (estado === 'valida_personalizada') {
    const jugador = (data as { jugador?: { nombre?: unknown; dorsal?: unknown } }).jugador;
    if (!jugador || typeof jugador.nombre !== 'string' || typeof jugador.dorsal !== 'number') {
      return { estado: 'invalida' };
    }
    return { estado, jugador: { nombre: jugador.nombre, dorsal: jugador.dorsal } };
  }
  return { estado: 'invalida' };
}

export type ConsumoInvitacion = {
  ok: boolean;
  codigo: string;
  nombre?: string;
  dorsal?: number;
  jugador_id?: number;
};

export function leerConsumoInvitacion(data: unknown): ConsumoInvitacion | null {
  if (!data || typeof data !== 'object') return null;
  const codigo = (data as { codigo?: unknown }).codigo;
  if (typeof codigo !== 'string') return null;
  const fila = data as { ok?: unknown; nombre?: unknown; dorsal?: unknown; jugador_id?: unknown };
  return {
    ok: fila.ok === true,
    codigo,
    nombre: typeof fila.nombre === 'string' ? fila.nombre : undefined,
    dorsal: typeof fila.dorsal === 'number' ? fila.dorsal : undefined,
    jugador_id: typeof fila.jugador_id === 'number' ? fila.jugador_id : undefined,
  };
}

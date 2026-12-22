import {
  NIVELES,
  NIVEL_LABEL,
  POSICION_LABEL,
  type Nivel,
  type Posicion,
} from '@/lib/playerOptions';

export type { Nivel, Posicion };

export const MOTIVO_OBJECION_MAX = 200;
export const COOLDOWN_OBJECION_DIAS = 30;
export const COOLDOWN_OBJECION_MS = COOLDOWN_OBJECION_DIAS * 24 * 60 * 60 * 1000;

export type EstadoObjecion = 'pendiente' | 'aceptada' | 'rechazada';
export type AccionFichaObjecion = 'objetar' | 'pendiente' | 'cooldown' | 'propio' | 'oculto';

export type CodigoObjecion =
  | 'admin'
  | 'sin_ficha'
  | 'propio'
  | 'sin_nivel'
  | 'nivel_sugerido'
  | 'motivo'
  | 'duplicada'
  | 'cooldown';

export function esNivel(value: unknown): value is Nivel {
  return typeof value === 'string' && (NIVELES as readonly string[]).includes(value);
}

export function etiquetaNivel(nivel: Nivel | null | undefined): string {
  if (!nivel) return 'Sin indicar';
  return NIVEL_LABEL[nivel];
}

export function otrasOpcionesNivel(actual: Nivel): Nivel[] {
  return NIVELES.filter((nivel) => nivel !== actual);
}

export function textoPosicion(
  principal: Posicion | null | undefined,
  alternativa: Posicion | null | undefined,
): string {
  if (!principal && !alternativa) return 'Sin indicar';
  if (!principal) return `Alt: ${POSICION_LABEL[alternativa!]}`;
  if (!alternativa) return POSICION_LABEL[principal];
  return `${POSICION_LABEL[principal]} · Alt: ${POSICION_LABEL[alternativa]}`;
}

export function mensajeObjecionDuplicada(nombre: string): string {
  return `Ya tienes una objeción pendiente para ${nombre}.`;
}

export function mensajeObjecionCooldown(nombre: string): string {
  return `Ya objetaste el nivel de ${nombre} hace poco.`;
}

export function textoBannerObjeciones(cantidad: number): string | null {
  if (cantidad <= 0) return null;
  if (cantidad === 1) return 'Tienes 1 objeción de nivel pendiente';
  return `Tienes ${cantidad} objeciones de nivel pendientes`;
}

/**
 * Un rechazo cuenta para el cooldown solo si fue explícito (`omiteCooldown`
 * en false), sigue vigente el mismo nivel que se confirmó y no han pasado
 * 30 días. Un cambio de nivel del admin marca `omiteCooldown` y no bloquea.
 */
export function rechazoEnCooldown(input: {
  estado: EstadoObjecion;
  omiteCooldown: boolean;
  resolvedAt: string | null;
  nivelActual: Nivel;
  nivelJugador: Nivel | null;
  ahora?: Date;
}): boolean {
  if (input.estado !== 'rechazada' || input.omiteCooldown) return false;
  if (!input.resolvedAt || input.nivelJugador == null) return false;
  if (input.nivelActual !== input.nivelJugador) return false;
  const resolved = new Date(input.resolvedAt).getTime();
  if (Number.isNaN(resolved)) return false;
  const ahora = (input.ahora ?? new Date()).getTime();
  return ahora - resolved < COOLDOWN_OBJECION_MS;
}

/** Misma regla que el trigger de `jugadores.nivel`: coincidir es aceptar. */
export function estadoAlCambiarNivel(
  nivelSugerido: Nivel,
  nivelNuevo: Nivel | null,
): 'aceptada' | 'rechazada' {
  return nivelNuevo != null && nivelSugerido === nivelNuevo ? 'aceptada' : 'rechazada';
}

export function presentacionObjecionAdmin(input: {
  nivelActual: Nivel;
  nivelSugerido: Nivel;
  nivelJugador: Nivel | null;
}): { aviso: string | null; mostrarCambiar: boolean } {
  const distinto = input.nivelJugador !== input.nivelActual;
  return {
    aviso: distinto ? `El nivel ya cambió a ${etiquetaNivel(input.nivelJugador)}` : null,
    mostrarCambiar: input.nivelSugerido !== input.nivelJugador,
  };
}

export function accionEnFicha(input: {
  esAdmin: boolean;
  tieneFicha: boolean;
  esPropio: boolean;
  nivelObjetado: Nivel | null;
  yaPendiente: boolean;
  enCooldown: boolean;
}): AccionFichaObjecion {
  if (input.esAdmin || !input.tieneFicha) return 'oculto';
  if (input.esPropio) return 'propio';
  if (input.nivelObjetado == null) return 'oculto';
  if (input.yaPendiente) return 'pendiente';
  if (input.enCooldown) return 'cooldown';
  return 'objetar';
}

export function validarAltaObjecion(input: {
  esAdmin: boolean;
  tieneFicha: boolean;
  esPropio: boolean;
  nivelObjetado: Nivel | null;
  nivelSugerido: unknown;
  motivo: unknown;
  yaPendiente: boolean;
  enCooldown: boolean;
  nombreObjetado: string;
}):
  | { ok: true; nivelSugerido: Nivel; motivo: string | null }
  | { ok: false; status: 400 | 403 | 409 | 429; code: CodigoObjecion; error: string } {
  if (input.esAdmin) {
    return { ok: false, status: 403, code: 'admin', error: 'Un administrador no objeta niveles' };
  }
  if (!input.tieneFicha) {
    return { ok: false, status: 403, code: 'sin_ficha', error: 'No hay un jugador vinculado a esta cuenta' };
  }
  if (input.esPropio) {
    return { ok: false, status: 403, code: 'propio', error: 'No puedes objetar tu propio nivel' };
  }
  if (input.nivelObjetado == null) {
    return { ok: false, status: 400, code: 'sin_nivel', error: 'Este jugador no tiene nivel asignado' };
  }
  if (!esNivel(input.nivelSugerido) || input.nivelSugerido === input.nivelObjetado) {
    return { ok: false, status: 400, code: 'nivel_sugerido', error: 'Elige otro nivel' };
  }

  let motivo: string | null = null;
  if (input.motivo != null && input.motivo !== '') {
    if (typeof input.motivo !== 'string') {
      return { ok: false, status: 400, code: 'motivo', error: 'El motivo no es válido' };
    }
    motivo = input.motivo.trim();
    if (motivo.length > MOTIVO_OBJECION_MAX) {
      return { ok: false, status: 400, code: 'motivo', error: 'El motivo admite 200 caracteres como máximo' };
    }
    if (!motivo) motivo = null;
  }

  if (input.yaPendiente) {
    return {
      ok: false,
      status: 409,
      code: 'duplicada',
      error: mensajeObjecionDuplicada(input.nombreObjetado),
    };
  }
  if (input.enCooldown) {
    return {
      ok: false,
      status: 429,
      code: 'cooldown',
      error: mensajeObjecionCooldown(input.nombreObjetado),
    };
  }

  return { ok: true, nivelSugerido: input.nivelSugerido, motivo };
}

/**
 * El perfil puede fijar el nivel una sola vez. Después se ignora en la
 * escritura: si el cuerpo pide otro valor, se rechaza.
 */
export function cambioNivelPerfil(
  nivelActual: Nivel | null,
  nivelPedido: Nivel | null | undefined,
): { ok: true; incluir: boolean; nivel?: Nivel | null } | { ok: false; error: string } {
  if (nivelPedido === undefined) return { ok: true, incluir: false };
  if (nivelActual != null && nivelPedido !== nivelActual) {
    return { ok: false, error: 'El nivel lo ajusta el administrador.' };
  }
  if (nivelActual != null) return { ok: true, incluir: false };
  return { ok: true, incluir: true, nivel: nivelPedido };
}

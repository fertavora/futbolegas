import { CUPO_TITULARES, parseEstadoInscripcion, type EstadoInscripcion } from '@/lib/inscripcionPartido';

export const NOTA_CUPO_TITULARES = 'Las 16 plazas de titular están cubiertas';

export const TOAST_CUPO_TITULARES = 'Las 16 plazas de titular ya están cubiertas';

const HTTP_ALTA: Record<string, number> = {
  estado_invalido: 400,
  datos_invalidos: 400,
  sin_permiso: 403,
  partido_no_encontrado: 404,
  jugador_no_encontrado: 404,
  cupo_titulares: 409,
  '23505': 500,
};

/**
 * Body vacío o sin `estado` sigue siendo titular, como el POST de antes.
 * Un `estado` presente que no sea titular, suplente o baja es inválido.
 */
export function resolverEstadoAlta(body: unknown): { ok: true; estado: EstadoInscripcion } | { ok: false } {
  if (body == null) return { ok: true, estado: 'titular' };
  if (typeof body !== 'object' || Array.isArray(body)) return { ok: false };
  if (!Object.prototype.hasOwnProperty.call(body, 'estado')) return { ok: true, estado: 'titular' };
  const valor = (body as { estado?: unknown }).estado;
  if (valor == null) return { ok: true, estado: 'titular' };
  const estado = parseEstadoInscripcion(valor);
  if (!estado) return { ok: false };
  return { ok: true, estado };
}

/** Con el cupo lleno el alta arranca en suplente. Si no, en titular. */
export function estadoInicialAlta(titulares: number, cupo = CUPO_TITULARES): EstadoInscripcion {
  return titulares >= cupo ? 'suplente' : 'titular';
}

export function cupoTitularesLleno(titulares: number, cupo = CUPO_TITULARES): boolean {
  return titulares >= cupo;
}

export function notaCupoTitulares(cupo = CUPO_TITULARES): string {
  return `Las ${cupo} plazas de titular están cubiertas`;
}

export function toastCupoTitulares(cupo = CUPO_TITULARES): string {
  return `Las ${cupo} plazas de titular ya están cubiertas`;
}

export function textoBotonAlta(estado: EstadoInscripcion): string {
  return `Añadir como ${estado}`;
}

export function textoToastAlta(nombre: string, estado: EstadoInscripcion): string {
  return `${nombre} añadido como ${estado}`;
}

export function puedeConfirmarAlta(hayJugador: boolean, enviando: boolean): boolean {
  return hayJugador && !enviando;
}

/** El suplente recibe orden de llegada. Titular y baja quedan en null. */
export function ordenLlegadaAlta(estado: EstadoInscripcion, siguiente: number | null): number | null {
  if (estado !== 'suplente') return null;
  return siguiente;
}

export function estadoHttpAlta(code: string): number {
  return HTTP_ALTA[code] ?? 400;
}

export function cuerpoRpc(data: unknown): Record<string, unknown> | null {
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      return null;
    }
    return null;
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, unknown>;
  return null;
}

export function ordenLlegadaDe(valor: unknown): number | null {
  if (typeof valor === 'number' && Number.isFinite(valor)) return valor;
  if (typeof valor === 'string' && valor.trim() && Number.isFinite(Number(valor))) return Number(valor);
  return null;
}

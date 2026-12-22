import dayjs from '@/lib/dayjsConfig';
import { LEAGUE_TIMEZONE } from '@/lib/dateUtils';
import { golesMarcador, ladoMarcador, tieneResultadoGuardado } from '@/lib/marcadorPartido';

export const LIMITE_ULTIMOS_PARTIDOS = 5;
export const LIMITE_CLASIFICACION_RESUMEN = 5;

export type PartidoConFecha = {
  fecha: string;
};

export type PartidoConResultado = PartidoConFecha & {
  equipo1_goles: unknown;
  equipo2_goles: unknown;
};

function esPasado(fecha: string, ahora: string): boolean {
  return typeof fecha === 'string' && fecha < ahora;
}

function porFechaDescendente<T extends PartidoConFecha>(partidos: readonly T[]): T[] {
  return [...partidos].sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0));
}

/** Los partidos ya jugados, del más reciente al más antiguo. Como mucho `limite`. */
export function ultimosPartidos<T extends PartidoConFecha>(
  partidos: readonly T[],
  ahora: string,
  limite = LIMITE_ULTIMOS_PARTIDOS,
): T[] {
  return porFechaDescendente(partidos.filter((partido) => esPasado(partido.fecha, ahora))).slice(0, limite);
}

/**
 * El partido jugado más reciente que aún no tiene los dos marcadores.
 * Un futuro sin resultado es el próximo, no un aviso.
 */
export function partidoResultadoPendiente<T extends PartidoConResultado>(
  partidos: readonly T[],
  ahora: string,
): T | null {
  return porFechaDescendente(
    partidos.filter((partido) => (
      esPasado(partido.fecha, ahora)
      && !tieneResultadoGuardado(partido.equipo1_goles, partido.equipo2_goles)
    )),
  )[0] ?? null;
}

export function topClasificacion<T>(filas: readonly T[], limite = LIMITE_CLASIFICACION_RESUMEN): T[] {
  return filas.slice(0, limite);
}

/** El ganador va en negrita. Empate y resultado pendiente, ninguno. */
export function golesEnNegrita(
  goles1: unknown,
  goles2: unknown,
  equipo: 'equipo1' | 'equipo2',
): boolean {
  return tonoLadoMarcador(goles1, goles2, equipo) === 'ganador';
}

export type TonoLadoMarcador = 'ganador' | 'perdedor' | 'neutro';

/** Empate y pendiente no marcan perdedor. Solo un ganador deja al otro en segundo plano. */
export function tonoLadoMarcador(
  goles1: unknown,
  goles2: unknown,
  equipo: 'equipo1' | 'equipo2',
): TonoLadoMarcador {
  const lado = ladoMarcador(golesMarcador(goles1), golesMarcador(goles2));
  if (lado !== 'equipo1' && lado !== 'equipo2') return 'neutro';
  return lado === equipo ? 'ganador' : 'perdedor';
}

export function claseTonoLado(tono: TonoLadoMarcador): string {
  if (tono === 'ganador') return 'font-bold text-foreground';
  if (tono === 'perdedor') return 'font-medium text-muted-foreground';
  return 'font-medium text-foreground';
}

/** Día y mes, sin punto. El año solo si no es el de `ahora` en la liga. */
export function fechaCorta(fecha: string, ahora = new Date()): string {
  const reloj = dayjs.utc(fecha);
  if (!fecha || !reloj.isValid()) return '';
  const local = reloj.locale('es');
  const mes = local.format('MMM').replace(/\.$/, '');
  const dia = local.format('D');
  const anio = local.format('YYYY');
  const anioActual = dayjs(ahora).tz(LEAGUE_TIMEZONE).format('YYYY');
  return anio === anioActual ? `${dia} ${mes}` : `${dia} ${mes} ${anio}`;
}

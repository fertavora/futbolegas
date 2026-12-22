import { encabezadoInscripcion } from '@/lib/inscripcionPartido';

export const SEPARADOR_GOLES = '\u2013';
export const MARCADOR_SIN_RESULTADO = `${SEPARADOR_GOLES} vs ${SEPARADOR_GOLES}`;
export const ETIQUETA_RESULTADO_PENDIENTE = 'Resultado pendiente';

export type LadoMarcador = 'pendiente' | 'empate' | 'equipo1' | 'equipo2';

function temporadaLimpia(temporada?: string | null): string {
  return typeof temporada === 'string' ? temporada.trim() : '';
}

/** Misma fecha y hora que el próximo partido, y la temporada al final si tiene nombre. */
export function lineaMarcador(fecha: string, temporada?: string | null, ahora = new Date()): string {
  const encabezado = encabezadoInscripcion(fecha, ahora);
  const nombre = temporadaLimpia(temporada);
  if (!encabezado) return nombre;
  return nombre ? `${encabezado.cuando} · ${nombre}` : encabezado.cuando;
}

export function golesMarcador(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isInteger(valor) && valor >= 0 ? valor : null;
}

/** Los dos marcadores informados, incluido el 0-0. Solo `null` es «sin resultado». */
export function tieneResultadoGuardado(goles1: unknown, goles2: unknown): boolean {
  return golesMarcador(goles1) !== null && golesMarcador(goles2) !== null;
}

export function ladoMarcador(goles1: number | null, goles2: number | null): LadoMarcador {
  if (goles1 === null || goles2 === null) return 'pendiente';
  if (goles1 === goles2) return 'empate';
  return goles1 > goles2 ? 'equipo1' : 'equipo2';
}

/** Nombre accesible del marcador. Con resultado no incluye el guion visual. */
export function ariaMarcador(
  equipo1: string,
  goles1: number | null,
  equipo2: string,
  goles2: number | null,
): string {
  const a = equipo1.trim();
  const b = equipo2.trim();
  if (goles1 !== null && goles2 !== null) return `${a} ${goles1}, ${b} ${goles2}`;
  return `${a} contra ${b}, ${ETIQUETA_RESULTADO_PENDIENTE.toLocaleLowerCase('es')}`;
}

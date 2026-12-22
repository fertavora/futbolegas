import { POSICIONES } from '@/lib/playerOptions';

/** Datos mínimos para colocar a un jugador en el campo. */
export type JugadorEnCampo = {
  dorsal: number;
  posicion_principal?: string | null;
};

/**
 * Líneas de atrás hacia adelante.
 * 4 jugadores elige el reparto más equilibrado entre [1, 3] y [2, 2].
 * Por encima de 9, filas de como mucho 4, sin dejar a nadie fuera.
 */
const FORMACIONES: Record<number, readonly number[]> = {
  5: [1, 2, 2],
  6: [1, 3, 2],
  7: [1, 3, 3],
  8: [1, 3, 2, 2],
  9: [1, 3, 3, 2],
};

const MAX_POR_LINEA_FALLBACK = 4;

function rangoPosicion(posicion: string | null | undefined): number {
  if (!posicion) return POSICIONES.length;
  const indice = (POSICIONES as readonly string[]).indexOf(posicion);
  return indice === -1 ? POSICIONES.length : indice;
}

function desequilibrio(linea: readonly number[]): number {
  return Math.max(...linea) - Math.min(...linea);
}

export function compararJugadoresCampo(a: JugadorEnCampo, b: JugadorEnCampo): number {
  const porPosicion = rangoPosicion(a.posicion_principal) - rangoPosicion(b.posicion_principal);
  if (porPosicion !== 0) return porPosicion;
  return a.dorsal - b.dorsal;
}

/** Defensa, mediocampista, delantero y, al final, quien no tenga posición. A igualdad, dorsal ascendente. */
export function ordenarJugadoresCampo<T extends JugadorEnCampo>(jugadores: readonly T[]): T[] {
  return [...jugadores].sort(compararJugadoresCampo);
}

export function repartoLineas(cantidad: number): number[] {
  if (!Number.isInteger(cantidad) || cantidad <= 0) return [];
  if (cantidad <= 3) return [cantidad];
  if (cantidad === 4) {
    const opciones = [[1, 3], [2, 2]] as const;
    const elegida = opciones.reduce((mejor, actual) => (
      desequilibrio(actual) < desequilibrio(mejor) ? actual : mejor
    ));
    return [...elegida];
  }

  const fija = FORMACIONES[cantidad];
  if (fija) return [...fija];

  const lineas: number[] = [];
  let resto = cantidad;
  while (resto > 0) {
    const tamano = Math.min(MAX_POR_LINEA_FALLBACK, resto);
    lineas.push(tamano);
    resto -= tamano;
  }
  return lineas;
}

/**
 * Líneas listas para pintar. La primera es la más atrasada.
 * Con `espejo`, el equipo de la mitad inferior invierte las líneas
 * (delanteros hacia el centro, línea atrasada abajo) y no el orden dentro de cada línea.
 */
export function lineasDelCampo<T extends JugadorEnCampo>(
  jugadores: readonly T[],
  espejo = false,
): T[][] {
  const ordenados = ordenarJugadoresCampo(jugadores);
  const lineas: T[][] = [];
  let cursor = 0;
  for (const tamano of repartoLineas(ordenados.length)) {
    lineas.push(ordenados.slice(cursor, cursor + tamano));
    cursor += tamano;
  }
  if (espejo) lineas.reverse();
  return lineas;
}

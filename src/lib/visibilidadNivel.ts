import type { Nivel } from '@/lib/playerOptions';

/**
 * Único punto de decisión: si quien no tiene sesión ve el nivel en la ficha.
 *
 * false → decisión de Fernando: solo lo ve quien tiene sesión. La API no
 *         incluye `nivel` en peticiones anónimas y anon no puede leer la columna.
 * true  → también lo vería un visitante (haría falta volver a conceder
 *         SELECT (nivel) a anon).
 */
export const NIVEL_VISIBLE_SIN_SESION = false;

export function nivelVisiblePara(tieneSesion: boolean): boolean {
  return NIVEL_VISIBLE_SIN_SESION || tieneSesion;
}

type ConNivel = { nivel?: Nivel | null };

/** Quita `nivel` cuando no debe salir en la respuesta pública. */
export function proyectarJugadorPublico<T extends ConNivel>(fila: T, tieneSesion: boolean): T {
  if (nivelVisiblePara(tieneSesion) || !('nivel' in fila)) return fila;
  const resto = { ...fila };
  delete resto.nivel;
  return resto;
}

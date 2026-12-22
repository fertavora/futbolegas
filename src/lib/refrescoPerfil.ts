import type { JugadorPerfil } from '@/types/Jugador';

/** Evita dos lecturas cuando `visibilitychange` y `focus` llegan juntos. */
export const ESPERA_REFRESCO_PERFIL_MS = 4000;

/** El service worker avisa a una PWA ya abierta al pulsar una notificación. */
export const MENSAJE_REFRESCO_PERFIL = 'litoral-refrescar-perfil';

export type LecturaPerfil =
  | { estado: 'ficha'; perfil: JugadorPerfil }
  | { estado: 'sin-ficha' }
  | { estado: 'sin-sesion' }
  | { estado: 'transitorio' };

export function clasificarLecturaPerfil(entrada: {
  ok: boolean;
  status: number;
  data: unknown;
}): LecturaPerfil {
  if (entrada.status === 401) return { estado: 'sin-sesion' };
  if (entrada.status === 404) return { estado: 'sin-ficha' };
  if (!entrada.ok) return { estado: 'transitorio' };
  const data = entrada.data;
  if (!data || typeof data !== 'object' || typeof (data as { id?: unknown }).id !== 'number') {
    return { estado: 'transitorio' };
  }
  return { estado: 'ficha', perfil: data as JugadorPerfil };
}

/** Un fallo de red no borra la ficha que ya teníamos. 401 y 404 sí. */
export function perfilTrasLectura(actual: JugadorPerfil | null, lectura: LecturaPerfil): JugadorPerfil | null {
  if (lectura.estado === 'transitorio') return actual;
  if (lectura.estado === 'ficha') return lectura.perfil;
  return null;
}

export function accionRefrescoPerfil(input: {
  haySesion: boolean;
  forzar: boolean;
  enCurso: boolean;
  ahora: number;
  ultimoInicio: number;
  esperaMs?: number;
}): 'sin-sesion' | 'en-curso' | 'espera' | 'pedir' {
  if (!input.haySesion) return 'sin-sesion';
  if (input.enCurso) return 'en-curso';
  const espera = input.esperaMs ?? ESPERA_REFRESCO_PERFIL_MS;
  if (!input.forzar && input.ultimoInicio > 0 && input.ahora - input.ultimoInicio < espera) {
    return 'espera';
  }
  return 'pedir';
}

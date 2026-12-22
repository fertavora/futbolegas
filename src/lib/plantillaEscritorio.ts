import { esNivel } from '@/lib/objecionesNivel';
import {
  esPosicion,
  NIVEL_LABEL,
  POSICION_LABEL,
  type Nivel,
  type Posicion,
} from '@/lib/playerOptions';

export const CLAVES_ADMIN = ['dorsal', 'nombre', 'posicion', 'nivel', 'admin', 'vinculada'] as const;
export const CLAVES_PUBLICAS = ['dorsal', 'nombre', 'temporadas', 'jugados'] as const;

export type ClaveAdmin = (typeof CLAVES_ADMIN)[number];
export type ClavePublica = (typeof CLAVES_PUBLICAS)[number];
export type DireccionOrden = 'asc' | 'desc';

type FilaBuscable = {
  id: number;
  nombre: string;
  dorsal: number;
};

export type FilaAdmin = FilaBuscable & {
  posicion_principal: Posicion | null;
  posicion_alternativa: Posicion | null;
  nivel: Nivel | null;
  es_admin: boolean;
  vinculado: boolean;
};

export type FilaPublica = FilaBuscable & {
  temporadas: number;
  total_jugados: number;
};

const RANGO_POSICION: Record<Posicion, number> = {
  defensa: 0,
  mediocampista: 1,
  delantero: 2,
};

const RANGO_NIVEL: Record<Nivel, number> = {
  paquete: 0,
  federado: 1,
  leyenda: 2,
};

const SIN_DATO = 99;

export function textoPosicion(fila: Pick<FilaAdmin, 'posicion_principal' | 'posicion_alternativa'>): string {
  if (!fila.posicion_principal) return 'Sin posición';
  const principal = POSICION_LABEL[fila.posicion_principal];
  if (!fila.posicion_alternativa) return principal;
  return `${principal} / ${POSICION_LABEL[fila.posicion_alternativa]}`;
}

export function textoNivel(nivel: Nivel | null | undefined): string {
  if (!nivel) return 'Sin nivel';
  return NIVEL_LABEL[nivel];
}

function rangoPosicion(fila: FilaAdmin): number {
  if (!fila.posicion_principal) return SIN_DATO;
  const alternativa = fila.posicion_alternativa == null ? -1 : RANGO_POSICION[fila.posicion_alternativa];
  return RANGO_POSICION[fila.posicion_principal] * 10 + alternativa;
}

function compararNombre(a: FilaBuscable, b: FilaBuscable): number {
  return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
}

function desempate(a: FilaBuscable, b: FilaBuscable): number {
  const porNombre = compararNombre(a, b);
  if (porNombre !== 0) return porNombre;
  if (a.dorsal !== b.dorsal) return a.dorsal - b.dorsal;
  return a.id - b.id;
}

function compararAdmin(a: FilaAdmin, b: FilaAdmin, clave: ClaveAdmin): number {
  let diff = 0;
  if (clave === 'dorsal') diff = a.dorsal - b.dorsal;
  else if (clave === 'nombre') diff = compararNombre(a, b);
  else if (clave === 'posicion') diff = rangoPosicion(a) - rangoPosicion(b);
  else if (clave === 'nivel') {
    const nivelA = a.nivel ? RANGO_NIVEL[a.nivel] : SIN_DATO;
    const nivelB = b.nivel ? RANGO_NIVEL[b.nivel] : SIN_DATO;
    diff = nivelA - nivelB;
  } else if (clave === 'admin') diff = Number(a.es_admin) - Number(b.es_admin);
  else diff = Number(a.vinculado) - Number(b.vinculado);
  if (diff !== 0) return diff;
  return desempate(a, b);
}

function compararPublica(a: FilaPublica, b: FilaPublica, clave: ClavePublica): number {
  let diff = 0;
  if (clave === 'dorsal') diff = a.dorsal - b.dorsal;
  else if (clave === 'nombre') diff = compararNombre(a, b);
  else if (clave === 'temporadas') diff = a.temporadas - b.temporadas;
  else diff = a.total_jugados - b.total_jugados;
  if (diff !== 0) return diff;
  return desempate(a, b);
}

function ordenar<T>(filas: readonly T[], comparar: (a: T, b: T) => number, direccion: DireccionOrden): T[] {
  const signo = direccion === 'asc' ? 1 : -1;
  return [...filas].sort((a, b) => signo * comparar(a, b));
}

export function ordenarPlantilla(
  filas: readonly FilaAdmin[],
  clave: ClaveAdmin,
  direccion: DireccionOrden,
): FilaAdmin[] {
  return ordenar(filas, (a, b) => compararAdmin(a, b, clave), direccion);
}

export function ordenarPlantillaPublica(
  filas: readonly FilaPublica[],
  clave: ClavePublica,
  direccion: DireccionOrden,
): FilaPublica[] {
  return ordenar(filas, (a, b) => compararPublica(a, b, clave), direccion);
}

/** Nombre o dorsal. Vacío devuelve la lista tal cual. */
export function filtrarPlantilla<T extends FilaBuscable>(filas: readonly T[], consulta: string): T[] {
  const texto = consulta.trim().toLocaleLowerCase('es');
  if (!texto) return [...filas];
  return filas.filter((fila) => {
    const nombre = fila.nombre.toLocaleLowerCase('es');
    return nombre.includes(texto) || String(fila.dorsal).includes(texto);
  });
}

function entero(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

function posicionDe(value: unknown): Posicion | null | undefined {
  if (value == null) return null;
  return esPosicion(value) ? value : undefined;
}

export function normalizarFilaAdmin(value: unknown): FilaAdmin | null {
  if (!value || typeof value !== 'object') return null;
  const fila = value as Record<string, unknown>;
  const id = entero(fila.id);
  const dorsal = entero(fila.dorsal);
  if (id == null || dorsal == null) return null;
  if (typeof fila.nombre !== 'string' || !fila.nombre.trim()) return null;
  if (typeof fila.es_admin !== 'boolean' || typeof fila.vinculado !== 'boolean') return null;
  const principal = posicionDe(fila.posicion_principal);
  const alternativa = posicionDe(fila.posicion_alternativa);
  if (principal === undefined || alternativa === undefined) return null;
  if (fila.nivel != null && !esNivel(fila.nivel)) return null;
  return {
    id,
    nombre: fila.nombre,
    dorsal,
    posicion_principal: principal,
    posicion_alternativa: alternativa,
    nivel: esNivel(fila.nivel) ? fila.nivel : null,
    es_admin: fila.es_admin,
    vinculado: fila.vinculado,
  };
}

export function normalizarFilaPublica(value: unknown): FilaPublica | null {
  if (!value || typeof value !== 'object') return null;
  const fila = value as Record<string, unknown>;
  const id = entero(fila.id);
  const dorsal = entero(fila.dorsal);
  const temporadas = entero(fila.temporadas);
  const totalJugados = entero(fila.total_jugados);
  if (id == null || dorsal == null || temporadas == null || totalJugados == null) return null;
  if (temporadas < 0 || totalJugados < 0) return null;
  if (typeof fila.nombre !== 'string' || !fila.nombre.trim()) return null;
  return {
    id,
    nombre: fila.nombre,
    dorsal,
    temporadas,
    total_jugados: totalJugados,
  };
}

import { esColorHex } from '@/lib/colorEquipo';

export const PALETA_CAMISETAS = [
  { nombre: 'Blanco', color: '#FFFFFF' },
  { nombre: 'Negro', color: '#18181B' },
  { nombre: 'Naranja', color: '#F97316' },
  { nombre: 'Rosa', color: '#CC379B' },
  { nombre: 'Amarillo', color: '#B2CF01' },
  { nombre: 'Azul', color: '#2563EB' },
  { nombre: 'Rojo', color: '#DC2626' },
  { nombre: 'Verde', color: '#15803D' },
  { nombre: 'Morado', color: '#7C3AED' },
  { nombre: 'Celeste', color: '#0284C7' },
] as const;

export type CamisetaGrupo = {
  id: number;
  grupo_id: number;
  equipo_id: number;
  nombre: string;
  color: string;
  camiseta: string | null;
  orden: number;
};

export function parseCamisetaUpdate(body: unknown):
  | { ok: true; value: { nombre?: string; color?: string } }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Datos no válidos' };
  const fila = body as { nombre?: unknown; color?: unknown };
  const value: { nombre?: string; color?: string } = {};
  if (fila.nombre !== undefined) {
    if (typeof fila.nombre !== 'string' || !fila.nombre.trim() || fila.nombre.trim().length > 40) {
      return { ok: false, error: 'El nombre de la camiseta no es válido' };
    }
    value.nombre = fila.nombre.trim();
  }
  if (fila.color !== undefined) {
    if (!esColorHex(fila.color)) return { ok: false, error: 'El color tiene que ser un hex #RRGGBB' };
    value.color = fila.color.toUpperCase();
  }
  if (value.nombre === undefined && value.color === undefined) {
    return { ok: false, error: 'No hay cambios que guardar' };
  }
  return { ok: true, value };
}

export function minimoCamisetas(cantidad: number): boolean {
  return cantidad >= 2;
}

export const COLOR_NEGRO = '#18181B';
export const COLOR_BLANCO = '#FFFFFF';

export const CAMISETAS_SIN_COLORES = [
  { nombre: 'Negro', color: COLOR_NEGRO },
  { nombre: 'Blanco', color: COLOR_BLANCO },
] as const;

export function hexCamiseta(color: string): string {
  return color.trim().toUpperCase();
}

export function nombreDePaleta(color: string): string | null {
  const hex = hexCamiseta(color);
  return PALETA_CAMISETAS.find((item) => hexCamiseta(item.color) === hex)?.nombre ?? null;
}

export function esSinColores(camisetas: readonly { color: string }[]): boolean {
  if (camisetas.length < 2) return false;
  const colores = new Set(camisetas.slice(0, 2).map((item) => hexCamiseta(item.color)));
  return colores.has(COLOR_NEGRO) && colores.has(COLOR_BLANCO);
}

export function mismosColoresCamiseta(
  a: readonly { color: string }[],
  b: readonly { color: string }[],
): boolean {
  if (a.length < 2 || b.length < 2) return false;
  return hexCamiseta(a[0].color) === hexCamiseta(b[0].color)
    && hexCamiseta(a[1].color) === hexCamiseta(b[1].color);
}

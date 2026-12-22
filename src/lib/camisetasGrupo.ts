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

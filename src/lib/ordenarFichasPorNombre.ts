export type FichaOrdenable = {
  id: number;
  nombre: string;
  dorsal: number;
};

/** Orden de la plantilla de administración: nombre en español, sin distinguir
 * mayúsculas ni tildes, y a igualdad de nombre el dorsal y después el id. */
export function compararFichasPorNombre(a: FichaOrdenable, b: FichaOrdenable): number {
  const porNombre = a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
  if (porNombre !== 0) return porNombre;
  if (a.dorsal !== b.dorsal) return a.dorsal - b.dorsal;
  return a.id - b.id;
}

export function ordenarFichasPorNombre<T extends FichaOrdenable>(fichas: readonly T[]): T[] {
  return [...fichas].sort(compararFichasPorNombre);
}

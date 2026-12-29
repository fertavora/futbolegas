export const SLUG_GRUPO_PRUEBA = 'ex-compis-uni';

export function rutaGrupo(ruta = '/'): string {
  if (!ruta || ruta === '/') return `/g/${SLUG_GRUPO_PRUEBA}`;
  return `/g/${SLUG_GRUPO_PRUEBA}${ruta.startsWith('/') ? ruta : `/${ruta}`}`;
}

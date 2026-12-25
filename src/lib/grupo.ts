export const COOKIE_GRUPO_ACTIVO = 'futbolegas_grupo';
export const STORAGE_GRUPO_ACTIVO = 'futbolegas_grupo';

export const RUTAS_LEGADO_GRUPO = [
  '/proximoPartido',
  '/partidos',
  '/clasificacion',
  '/jugadores',
  '/administracion',
  '/mi-perfil',
  '/armarEquipos',
  '/partidoDetalle',
  '/jugadorDetalle',
  '/resumen',
] as const;

export type RolGrupo = 'admin' | 'jugador';

export type GrupoResumen = {
  id: number;
  slug: string;
  nombre: string;
  escudo_url: string | null;
  rol: RolGrupo | null;
  archivado_at: string | null;
  cupo_titulares: number;
  dia_semana: string | null;
  hora_habitual: string | null;
};

const SLUG_KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugGrupoValido(valor: unknown): valor is string {
  return typeof valor === 'string' && valor.length >= 2 && valor.length <= 64 && SLUG_KEBAB.test(valor);
}

export function hrefGrupo(slug: string, ruta = '/'): string {
  const limpia = ruta.startsWith('/') ? ruta : `/${ruta}`;
  if (limpia === '/') return `/g/${slug}`;
  return `/g/${slug}${limpia}`;
}

export function slugDesdeRuta(pathname: string): string | null {
  const partes = pathname.split('/').filter(Boolean);
  if (partes[0] !== 'g' || !partes[1]) return null;
  return slugGrupoValido(partes[1]) ? partes[1] : null;
}

export function rutaSinGrupo(pathname: string): string {
  const slug = slugDesdeRuta(pathname);
  if (!slug) return pathname || '/';
  const resto = pathname.slice(`/g/${slug}`.length);
  return resto === '' ? '/' : resto;
}

export function esRutaLegadoGrupo(pathname: string): boolean {
  if (pathname === '/') return true;
  return RUTAS_LEGADO_GRUPO.some((prefijo) => pathname === prefijo || pathname.startsWith(`${prefijo}/`));
}

export function destinoInicio(opciones: {
  grupos: readonly { slug: string }[];
  ultimoSlug?: string | null;
}): string {
  const grupos = opciones.grupos.filter((grupo) => slugGrupoValido(grupo.slug));
  if (grupos.length === 0) return '/mis-grupos';
  if (grupos.length === 1) return hrefGrupo(grupos[0].slug);
  const ultimo = opciones.ultimoSlug;
  if (ultimo && grupos.some((grupo) => grupo.slug === ultimo)) {
    return hrefGrupo(ultimo);
  }
  return hrefGrupo(grupos[0].slug);
}

export function destinoLegado(pathname: string, search: string, slug: string): string {
  const destino = hrefGrupo(slug, pathname === '/' || pathname === '/resumen' ? '/' : pathname);
  return search ? `${destino}?${search}` : destino;
}

export function puedeAdministrarGrupo(opciones: {
  superadmin: boolean;
  rol: RolGrupo | null | undefined;
}): boolean {
  return opciones.superadmin || opciones.rol === 'admin';
}

export function confirmacionEliminarGrupo(nombreGrupo: string, escrito: string): boolean {
  return escrito.trim() === nombreGrupo.trim() && nombreGrupo.trim().length > 0;
}

export function rolGrupoValido(valor: unknown): valor is RolGrupo {
  return valor === 'admin' || valor === 'jugador';
}

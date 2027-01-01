export const COOKIE_GRUPO_ACTIVO = 'futbolegas_grupo';
export const STORAGE_GRUPO_ACTIVO = 'futbolegas_grupo';

export const RUTAS_LEGADO_GRUPO = [
  '/proximoPartido',
  '/partidos',
  '/clasificacion',
  '/reglas',
  '/jugadores',
  '/administracion',
  '/configuracion',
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

/** Con slug de grupo, la ruta cuelga de `/g/[slug]`. Sin slug se deja igual. */
export function hrefEnGrupo(slug: string | null | undefined, ruta: string): string {
  return slugGrupoValido(slug) ? hrefGrupo(slug, ruta) : ruta;
}

/** Reescribe un aviso (`/proximoPartido`, `/partidoDetalle/1`) al grupo del partido. */
export function urlAvisoGrupo(slug: string | null | undefined, url: string): string {
  if (!url.startsWith('/') || url.startsWith('//') || url.startsWith('/g/')) return url;
  const corte = url.indexOf('?');
  const path = corte === -1 ? url : url.slice(0, corte);
  const query = corte === -1 ? '' : url.slice(corte);
  if (path !== '/' && !esRutaLegadoGrupo(path)) return url;
  return `${hrefEnGrupo(slug, path)}${query}`;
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
  const ruta = pathname === '/configuracion' ? '/administracion' : pathname;
  const destino = hrefGrupo(slug, ruta === '/' || ruta === '/resumen' ? '/' : ruta);
  return search ? `${destino}?${search}` : destino;
}

export function puedeAdministrarGrupo(opciones: {
  superadmin: boolean;
  rol: RolGrupo | null | undefined;
}): boolean {
  return opciones.superadmin || opciones.rol === 'admin';
}

/** Puede editar pantallas de gestión según el rol del grupo en contexto. */
export function puedeEditarGrupo(contexto: {
  superadmin: boolean;
  grupo: { rol: RolGrupo | null } | null;
} | null | undefined): boolean {
  if (!contexto) return false;
  return puedeAdministrarGrupo({
    superadmin: contexto.superadmin,
    rol: contexto.grupo?.rol ?? null,
  });
}

export function confirmacionEliminarGrupo(nombreGrupo: string, escrito: string): boolean {
  return escrito.trim() === nombreGrupo.trim() && nombreGrupo.trim().length > 0;
}

export function rolGrupoValido(valor: unknown): valor is RolGrupo {
  return valor === 'admin' || valor === 'jugador';
}

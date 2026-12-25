import { rutaInterna } from '@/lib/destinoLogin';

const RUTAS_PUBLICAS = [
  '/acceso-jugadores',
  '/login',
  '/registro',
] as const;

export function esRutaPublicaSinSesion(pathname: string): boolean {
  if (RUTAS_PUBLICAS.some((ruta) => pathname === ruta || pathname.startsWith(`${ruta}/`))) {
    return true;
  }
  if (pathname === '/auth' || pathname.startsWith('/auth/')) return true;
  if (pathname === '/api/auth' || pathname.startsWith('/api/auth/')) return true;
  if (pathname === '/demo' || pathname.startsWith('/demo/')) return true;
  if (pathname.startsWith('/invitacion/')) return true;
  if (pathname.startsWith('/unirme/')) return true;
  if (pathname.startsWith('/api/unirme/')) return true;
  if (pathname === '/api/dev/log-error') return true;
  return false;
}

export function esApiProtegida(pathname: string): boolean {
  return pathname.startsWith('/api/')
    && !pathname.startsWith('/api/auth/')
    && !pathname.startsWith('/api/unirme/')
    && pathname !== '/api/dev/log-error';
}

export function pantallaLoginPara(pathname: string): '/login' | '/acceso-jugadores' {
  if (
    pathname === '/login'
    || pathname.startsWith('/administracion')
    || pathname.startsWith('/armarEquipos')
    || pathname.startsWith('/superadmin')
    || pathname.includes('/administracion')
    || pathname.includes('/armarEquipos')
    || pathname.includes('/configuracion')
  ) {
    return '/login';
  }
  return '/acceso-jugadores';
}

export function destinoLoginSinSesion(pathname: string, search = ''): string {
  const pantalla = pantallaLoginPara(pathname);
  const actual = search ? `${pathname}?${search.replace(/^\?/, '')}` : pathname;
  const next = rutaInterna(actual);
  if (!next) return pantalla;
  return `${pantalla}?next=${encodeURIComponent(next)}`;
}

export function respuestaApiSinSesion(): { error: string } {
  return { error: 'Unauthorized' };
}

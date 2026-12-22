const ORIGEN_INTERNO = 'http://destino.interno';

/** Marca en user_metadata que este jugador ya pasó su primer acceso. */
export const META_YA_ACCEDIO = 'ya_accedio';

export function faltaPosicionPrincipal(valor: unknown): boolean {
  if (typeof valor !== 'string') return true;
  const texto = valor.trim();
  return texto === '' || texto.toLocaleLowerCase('es-ES') === 'sin indicar';
}

export function esPrimerAcceso(user: { user_metadata?: Record<string, unknown> } | null | undefined): boolean {
  if (!user) return false;
  return user.user_metadata?.[META_YA_ACCEDIO] !== true;
}

/**
 * Ruta interna relativa, o null si es externa, protocol-relative o de acceso.
 * Rechaza esquemas, hosts y barras invertidas para no abrir redirecciones.
 */
export function rutaInterna(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const bruto = valor.trim();
  if (!bruto || bruto.length > 2048) return null;
  if (!bruto.startsWith('/') || bruto.startsWith('//') || bruto.startsWith('/\\')) return null;
  if (/[\\\u0000-\u001F\u007F]/.test(bruto)) return null;

  let url: URL;
  try {
    url = new URL(bruto, ORIGEN_INTERNO);
  } catch {
    return null;
  }
  if (url.origin !== ORIGEN_INTERNO) return null;

  const ruta = `${url.pathname}${url.search}${url.hash}`;
  if (!ruta.startsWith('/') || ruta.startsWith('//')) return null;
  // %2F y %5C, si se decodifican después, vuelven a ser una ruta externa.
  if (/%2f|%5c/i.test(ruta)) return null;
  if (url.pathname === '/acceso-jugadores' || url.pathname === '/login' || url.pathname === '/registro') return null;
  return ruta;
}

function pathnameDe(ruta: string): string {
  const consulta = ruta.search(/[?#]/);
  const path = consulta === -1 ? ruta : ruta.slice(0, consulta);
  return path || '/';
}

/** /mi-perfil solo enseña un error si la cuenta no tiene jugador. */
export function nextPidePerfil(next: string | null | undefined): boolean {
  const ruta = rutaInterna(next);
  if (!ruta) return false;
  const path = pathnameDe(ruta);
  return path === '/mi-perfil' || path.startsWith('/mi-perfil/');
}

/**
 * Superadmin sin ficha: /administracion, o `next` si es una ruta interna.
 * Sin jugador vinculado (o sin saberlo), /mi-perfil no cuenta.
 * Jugador, también si es jugador-admin: /mi-perfil si es el primer acceso o
 * falta la posición; si no, `next` o Inicio.
 */
export function destinoTrasLogin(opciones: {
  esAdmin: boolean;
  primerAcceso: boolean;
  faltaPosicion: boolean;
  /** false solo cuando la cuenta tiene una ficha de jugador. */
  sinJugador?: boolean;
  next: string | null;
}): string {
  const tieneFicha = opciones.sinJugador === false;
  if (opciones.esAdmin && !tieneFicha) {
    const next = rutaInterna(opciones.next);
    if (next && !nextPidePerfil(next)) return next;
    return '/administracion';
  }
  const next = rutaInterna(opciones.next);
  // La invitación /unirme tiene que completarse aunque falte el primer acceso
  // o la posición: si no, el jugador nunca llega a unirse al grupo.
  if (next && next.startsWith('/unirme/')) return next;
  if (opciones.primerAcceso || opciones.faltaPosicion) return '/mi-perfil';
  return next ?? '/';
}

export function hrefEntrar(pathname: string, search: string): string {
  const ruta = pathname || '/';
  const actual = search ? `${ruta}?${search}` : ruta;
  return `/acceso-jugadores?next=${encodeURIComponent(actual)}`;
}

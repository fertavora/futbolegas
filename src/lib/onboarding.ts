import { tokenInvitacionValido } from '@/lib/invitacion';

const TOKEN_EN_RUTA = /\/(?:unirme|invitacion)\/([A-Za-z0-9_-]{43,128})(?:[/?#]|$)/;

/** Saca el token de un enlace /unirme, /invitacion o del propio código. */
export function extraerTokenInvitacion(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const texto = valor.trim();
  if (!texto) return null;
  if (tokenInvitacionValido(texto)) return texto;
  try {
    const url = new URL(texto, 'http://destino.interno');
    const match = url.pathname.match(/^\/(?:unirme|invitacion)\/([^/]+)$/);
    const desdeUrl = match?.[1];
    if (desdeUrl && tokenInvitacionValido(desdeUrl)) return desdeUrl;
  } catch {
    // No es una URL: se prueba el patrón suelto.
  }
  const suelto = valor.trim().match(TOKEN_EN_RUTA);
  const candidato = suelto?.[1];
  if (candidato && tokenInvitacionValido(candidato)) return candidato;
  return null;
}

export function rutaUnirme(token: string): string {
  return `/unirme/${token}`;
}

export function nombrePerfilValido(valor: unknown): valor is string {
  return typeof valor === 'string' && valor.trim().length >= 2 && valor.trim().length <= 80;
}

export function destinoTrasFicha(opciones: {
  next?: string | null;
  unirme?: string | null;
}): string {
  if (opciones.unirme && tokenInvitacionValido(opciones.unirme)) {
    return rutaUnirme(opciones.unirme);
  }
  if (typeof opciones.next === 'string' && opciones.next.startsWith('/') && !opciones.next.startsWith('//')) {
    return opciones.next;
  }
  return '/crear-grupo';
}

export function horarioGrupoTexto(dia: string | null | undefined, hora: string | null | undefined): string | null {
  const diaLimpio = typeof dia === 'string' ? dia.trim() : '';
  const horaLimpia = typeof hora === 'string' ? hora.trim().slice(0, 5) : '';
  if (!diaLimpio && !horaLimpia) return null;
  if (diaLimpio && horaLimpia) {
    const diaTitulo = diaLimpio.charAt(0).toLocaleUpperCase('es') + diaLimpio.slice(1);
    return `${diaTitulo} · ${horaLimpia}`;
  }
  return diaLimpio || horaLimpia;
}

export function slugCandidatoDesdeNombre(nombre: string): string {
  const base = nombre
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('es')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(base) && base.length >= 2 && base.length <= 64) return base;
  if (base.length === 1) return `${base}-grupo`;
  return 'grupo';
}

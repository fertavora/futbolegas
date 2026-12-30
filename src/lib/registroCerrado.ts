import { rutaInterna } from '@/lib/destinoLogin';
import { tokenInvitacionValido } from '@/lib/invitacion';

/** Demo pública. El botón «Probar la demo» siempre apunta aquí. */
export const URL_DEMO_PUBLICA = 'https://demo.futbolegas.app';

/** Query que marca el estado cerrado cuando el flag no está activo (p. ej. OAuth). */
export const QUERY_REGISTRO_CERRADO = 'cerrado';

export const TEXTOS_REGISTRO_CERRADO = {
  titulo: 'Futbolegas abre pronto',
  cuerpo:
    'Por ahora no aceptamos cuentas nuevas. Mientras tanto, puedes probar la app con un grupo de ejemplo, sin registrarte.',
  botonDemo: 'Probar la demo',
  enlaceLogin: '¿Ya tienes cuenta? Inicia sesión',
  unirmeAntes: 'Te han invitado a ',
  unirmeDespues:
    ', pero todavía no aceptamos cuentas nuevas. Guarda este enlace: funcionará en cuanto abramos.',
  botonLogin: 'Iniciar sesión',
  enlaceDemo: 'Mientras tanto, prueba la demo',
} as const;

/** Solo el valor exacto `true` cierra el registro. Ausente u otro valor = abierto. */
export function registroCerrado(): boolean {
  return process.env.NEXT_PUBLIC_REGISTRO_CERRADO === 'true';
}

export function registroCerradoPedido(valor: string | null | undefined): boolean {
  return valor === '1' || valor === 'true';
}

export function registroCerradoVisible(pedido?: string | null): boolean {
  return registroCerrado() || registroCerradoPedido(pedido);
}

/** En /acceso-jugadores con el alta cerrada, Entrar solo repetiría la misma tarjeta. */
export function ocultarEntrarEnAccesoCerrado(pathname: string, pedido?: string | null): boolean {
  return pathname === '/acceso-jugadores' && registroCerradoVisible(pedido);
}

function textoDe(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return '';
}

function codigoDe(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  if ('code' in error && typeof error.code === 'string') return error.code;
  if ('error_code' in error && typeof error.error_code === 'string') return error.error_code;
  if ('error' in error && typeof error.error === 'string') return error.error;
  return '';
}

function descripcionDe(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  if ('error_description' in error && typeof error.error_description === 'string') {
    return error.error_description;
  }
  return '';
}

/** Detecta el rechazo de GoTrue cuando «Allow new users to sign up» está apagado. */
export function esErrorRegistroCerrado(error: unknown): boolean {
  if (typeof error === 'string' && error.trim().toLowerCase() === 'signup_disabled') return true;
  if (codigoDe(error).trim().toLowerCase() === 'signup_disabled') return true;

  const junto = `${textoDe(error)} ${descripcionDe(error)}`.toLocaleLowerCase('en-US');
  return (
    junto.includes('signup_disabled')
    || junto.includes('signups not allowed')
    || junto.includes('signup is disabled')
    || junto.includes('sign ups (new account creation) are disabled')
  );
}

export function errorOauthRegistroCerrado(params: {
  error?: string | null;
  error_code?: string | null;
  error_description?: string | null;
}): boolean {
  return esErrorRegistroCerrado({
    error: params.error ?? undefined,
    error_code: params.error_code ?? undefined,
    error_description: params.error_description ?? undefined,
    message: params.error_description || params.error || params.error_code || '',
  });
}

function tokenUnirmeDeNext(next: string | null | undefined): string | null {
  const interno = rutaInterna(next);
  if (!interno) return null;
  const coincidencia = /^\/unirme\/([^/?#]+)$/.exec(interno.split('?')[0] ?? '');
  const token = coincidencia?.[1];
  return tokenInvitacionValido(token) ? token : null;
}

/** Destino tras un alta bloqueada: la invitación si venía de /unirme, si no /registro. */
export function destinoTrasRegistroCerrado(opciones: {
  token?: string | null;
  next?: string | null;
}): string {
  const token = tokenInvitacionValido(opciones.token)
    ? opciones.token
    : tokenUnirmeDeNext(opciones.next);
  if (token) return `/unirme/${token}?${QUERY_REGISTRO_CERRADO}=1`;

  const next = rutaInterna(opciones.next);
  if (next) {
    return `/registro?${QUERY_REGISTRO_CERRADO}=1&next=${encodeURIComponent(next)}`;
  }
  return `/registro?${QUERY_REGISTRO_CERRADO}=1`;
}

export function rutaLoginConNext(next: string | null | undefined): string {
  const interno = rutaInterna(next);
  return interno
    ? `/acceso-jugadores?next=${encodeURIComponent(interno)}`
    : '/acceso-jugadores';
}

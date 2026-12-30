import { rutaInterna } from '@/lib/destinoLogin';
import { destinoTrasFicha } from '@/lib/onboarding';

export const TEXTO_SIN_CUENTA = 'No encontramos ninguna cuenta con este correo';
export const TEXTO_PRIMERA_VEZ_ABIERTO = '¿Primera vez? Entra con Google y crea tu grupo en un minuto.';
export const ERROR_LOGIN_GENERICO = 'No se pudo iniciar sesión.';

/**
 * Cuenta sin ficha: con el registro cerrado se rechaza.
 * Con el registro abierto el primer acceso es el alta, no un rechazo.
 */
export function decisionSinFicha(registroCerrado: boolean): 'rechazar' | 'alta' {
  return registroCerrado ? 'rechazar' : 'alta';
}

/** Tras crear la ficha: la invitación si venía de /unirme; si no, el asistente. */
export function destinoTrasPrimerAlta(opciones: {
  next?: string | null;
  unirme?: string | null;
}): string {
  const unirme = opciones.unirme
    ?? (rutaInterna(opciones.next)?.startsWith('/unirme/')
      ? rutaInterna(opciones.next)!.slice('/unirme/'.length)
      : null);
  if (unirme) return destinoTrasFicha({ unirme, next: opciones.next });
  const next = rutaInterna(opciones.next);
  if (next) return next;
  return '/crear-grupo';
}

export function rutaCompletarPerfilAlta(next?: string | null): string {
  const destino = destinoTrasPrimerAlta({ next });
  return `/completar-perfil?next=${encodeURIComponent(destino)}`;
}

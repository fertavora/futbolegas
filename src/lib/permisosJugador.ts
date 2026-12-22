export type AccionPermiso =
  | 'sin-cuenta'
  | 'conceder'
  | 'revocar'
  | 'revocar-propio'
  | 'solo-principal'
  | 'sin-accion';

export const NOTA_SIN_CUENTA = 'Necesita cuenta vinculada para ser administrador';
export const NOTA_SOLO_PRINCIPAL = 'Solo el administrador principal puede quitar este permiso';
export const ETIQUETA_HACER_ADMIN = 'Hacer administrador';
export const ETIQUETA_QUITAR_ADMIN = 'Quitar administrador';
export const ETIQUETA_DEJAR_ADMIN = 'Dejar de ser administrador';

export function accionPermisoJugador(input: {
  vinculado: boolean;
  esAdmin: boolean;
  esPropio: boolean;
  llamanteSuperAdmin: boolean;
}): AccionPermiso {
  if (!input.vinculado) return 'sin-cuenta';
  if (!input.esAdmin) return 'conceder';
  if (input.esPropio && !input.llamanteSuperAdmin) return 'revocar-propio';
  if (!input.esPropio && input.llamanteSuperAdmin) return 'revocar';
  if (!input.esPropio) return 'solo-principal';
  return 'sin-accion';
}

export function textoConfirmacionPermiso(accion: 'conceder' | 'revocar' | 'revocar-propio', nombre: string): string {
  if (accion === 'conceder') {
    return `¿Dar permisos de administrador a ${nombre}? Podrá gestionar partidos, equipos y plantilla.`;
  }
  if (accion === 'revocar-propio') {
    return '¿Dejar de ser administrador? Perderás el acceso a Administración al instante.';
  }
  return `¿Quitar permisos de administrador a ${nombre}?`;
}

export function textoToastPermiso(accion: 'conceder' | 'revocar' | 'revocar-propio', nombre: string): string {
  if (accion === 'conceder') return `${nombre} ahora es administrador`;
  if (accion === 'revocar-propio') return 'Ya no eres administrador';
  return `${nombre} ya no es administrador`;
}

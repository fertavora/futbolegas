export const TEXTO_CONFIRMAR_TITULAR = 'Has pasado de suplente a titular. Confirma si puedes jugar.';

export const TOAST_TITULAR_CONFIRMADO = 'Titular confirmado';

export function textoPromovido(nombre: string): string {
  return `${nombre} pasado a titular (a confirmar)`;
}

/** Aviso discreto de Armar equipos. Cero o un número inválido no dice nada. */
export function textoTitularesPendientes(cantidad: number): string | null {
  if (!Number.isInteger(cantidad) || cantidad < 1) return null;
  if (cantidad === 1) return '1 titular pendiente de confirmar';
  return `${cantidad} titulares pendientes de confirmar`;
}

export function esAccionPromoverTitular(body: unknown): boolean {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  return (body as { accion?: unknown }).accion === 'promover_titular';
}

export function estadoHttpPromocion(code: string): number {
  if (code === 'cupo_titulares' || code === 'no_es_suplente') return 409;
  if (code === 'sin_permiso') return 403;
  if (code === 'partido_no_encontrado') return 404;
  return 400;
}

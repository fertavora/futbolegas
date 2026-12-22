type UsuarioConRol = {
  app_metadata?: object | null;
} | null | undefined;

function rolDe(metadata: object | null | undefined): unknown {
  if (!metadata || !('role' in metadata)) return undefined;
  return metadata.role;
}

// El administrador se marca en el JWT. El usuario no puede escribir app_metadata.
export function isAdminUser(user: UsuarioConRol): boolean {
  return rolDe(user?.app_metadata) === 'admin';
}

/** Claim `app_metadata.role` del access token. RLS lee el mismo sitio. */
export function isAdminAccessToken(accessToken: string | null | undefined): boolean {
  if (!accessToken) return false;
  const parte = accessToken.split('.')[1];
  if (!parte) return false;
  try {
    const b64 = parte.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (caracter) => caracter.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as { app_metadata?: unknown };
    const metadata = payload.app_metadata;
    if (!metadata || typeof metadata !== 'object') return false;
    return rolDe(metadata) === 'admin';
  } catch {
    return false;
  }
}

/**
 * Superadmin si lo dice el usuario de Auth o el access token ya emitido.
 * `getSession()` a veces guarda un usuario sin `app_metadata` aunque el JWT sí lo traiga.
 * Un jugador-admin no lleva este claim: su permiso está en `jugadores.es_admin`.
 */
export function esAdmin(user: UsuarioConRol, accessToken?: string | null): boolean {
  return isAdminUser(user) || isAdminAccessToken(accessToken);
}

export function permisosDeCuenta(opciones: {
  superAdmin: boolean;
  jugadorId: number | null;
  esAdminFicha: boolean;
}): {
  isSuperAdmin: boolean;
  isAdmin: boolean;
  isPlayer: boolean;
  jugadorId: number | null;
} {
  const isPlayer = typeof opciones.jugadorId === 'number';
  return {
    isSuperAdmin: opciones.superAdmin,
    isAdmin: opciones.superAdmin || opciones.esAdminFicha,
    isPlayer,
    jugadorId: isPlayer ? opciones.jugadorId : null,
  };
}

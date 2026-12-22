import 'server-only';

function leerEnv(nombre: string): string | undefined {
  return process.env[nombre];
}

/**
 * Login de jugadores con email y contraseña. Solo local y QA.
 * La clave se lee en caliente para que el contenedor de QA pueda activarla
 * sin recompilar. En un deploy de Vercel marcado como production no se enciende.
 */
export function accesoPruebaHabilitado(): boolean {
  if (leerEnv('VERCEL_ENV') === 'production') return false;
  const clave = ['PLAYER', 'TEST', 'AUTH'].join('_');
  return leerEnv(clave) === '1';
}

/** Cuenta de demostración. El email no es un secreto; la contraseña de la demo pública tampoco. */
export const EMAIL_DEMO_POR_DEFECTO = 'demo@futbolegas.com';
export const PASSWORD_DEMO_POR_DEFECTO = 'password123';
export const SLUG_GRUPO_DEMO_POR_DEFECTO = 'ex-compis-uni';
export const APP_URL_PRODUCCION = 'https://inicio.futbolegas.app';
export const APP_URL_LOCAL = 'http://localhost:6300';

export function modoDemoActivo(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
}

/**
 * La demo se construye sin NEXT_PUBLIC_REGISTRO_CERRADO. Este flag propio
 * indica que inicio.futbolegas.app tiene el alta cerrada: la franja deja
 * de ofrecer «Crear mi grupo real».
 */
export function registroCerradoEnInicio(): boolean {
  return process.env.NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO === 'true';
}

export const TEXTO_FRANJA_CUENTAS_PRONTO = 'Las cuentas nuevas abren pronto';

export function emailCuentaDemo(): string {
  const desdeEnv = process.env.NEXT_PUBLIC_DEMO_EMAIL || process.env.DEMO_EMAIL;
  const email = (desdeEnv || EMAIL_DEMO_POR_DEFECTO).trim().toLowerCase();
  return email || EMAIL_DEMO_POR_DEFECTO;
}

export function passwordCuentaDemoPublica(): string {
  const desdeEnv = process.env.NEXT_PUBLIC_DEMO_PASSWORD || process.env.DEMO_PASSWORD;
  const password = (desdeEnv || PASSWORD_DEMO_POR_DEFECTO).trim();
  return password || PASSWORD_DEMO_POR_DEFECTO;
}

export function urlAppReal(): string {
  const desdeEnv = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (desdeEnv) return desdeEnv.replace(/\/$/, '');
  if (process.env.NODE_ENV === 'production') return APP_URL_PRODUCCION;
  return APP_URL_LOCAL;
}

export function slugGrupoDemo(): string {
  const slug = (process.env.DEMO_GRUPO_SLUG || SLUG_GRUPO_DEMO_POR_DEFECTO).trim();
  return slug || SLUG_GRUPO_DEMO_POR_DEFECTO;
}

export function esCuentaDemo(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === emailCuentaDemo();
}

/** Cuenta de demostración. El email no es un secreto; la contraseña sí. */
export const EMAIL_DEMO_POR_DEFECTO = 'demo@futbolegas.com';
export const SLUG_GRUPO_DEMO_POR_DEFECTO = 'ex-compis-uni';

export function emailCuentaDemo(): string {
  const desdeEnv = process.env.NEXT_PUBLIC_DEMO_EMAIL || process.env.DEMO_EMAIL;
  const email = (desdeEnv || EMAIL_DEMO_POR_DEFECTO).trim().toLowerCase();
  return email || EMAIL_DEMO_POR_DEFECTO;
}

export function slugGrupoDemo(): string {
  const slug = (process.env.DEMO_GRUPO_SLUG || SLUG_GRUPO_DEMO_POR_DEFECTO).trim();
  return slug || SLUG_GRUPO_DEMO_POR_DEFECTO;
}

export function esCuentaDemo(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === emailCuentaDemo();
}

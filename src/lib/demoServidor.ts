import 'server-only';
import { emailCuentaDemo, slugGrupoDemo } from '@/lib/demo';
import { slugGrupoValido } from '@/lib/grupo';

function leerEnv(nombre: string): string | undefined {
  return process.env[nombre];
}

/**
 * Entrada /demo. En Vercel production solo se enciende con DEMO_AUTH=1
 * y DEMO_PASSWORD. En local y QA queda disponible para el esqueleto.
 */
export function demoHabilitado(): boolean {
  if (leerEnv('NEXT_PUBLIC_DEMO_MODE') === 'true') {
    return Boolean(passwordCuentaDemo());
  }
  if (leerEnv('VERCEL_ENV') === 'production') {
    return leerEnv('DEMO_AUTH') === '1' && Boolean(passwordCuentaDemo());
  }
  if (leerEnv('DEMO_AUTH') === '0') return false;
  return Boolean(passwordCuentaDemo());
}

export function passwordCuentaDemo(): string {
  const desdeEnv = leerEnv('DEMO_PASSWORD')?.trim() || leerEnv('NEXT_PUBLIC_DEMO_PASSWORD')?.trim() || '';
  if (desdeEnv) return desdeEnv;
  if (leerEnv('VERCEL_ENV') === 'production' && leerEnv('NEXT_PUBLIC_DEMO_MODE') !== 'true') return '';
  return 'password123';
}

export function credencialesDemo(): { email: string; password: string; slug: string } | null {
  if (!demoHabilitado()) return null;
  const email = emailCuentaDemo();
  const password = passwordCuentaDemo();
  const slug = slugGrupoDemo();
  if (!email || !password || !slugGrupoValido(slug)) return null;
  return { email, password, slug };
}

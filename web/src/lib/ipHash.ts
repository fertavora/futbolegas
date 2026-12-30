import { createHash } from 'node:crypto';

export function hashIp(ip: string): string {
  return createHash('sha256').update(ip.trim() || 'desconocida').digest('hex');
}

function primeraIp(valor: string | null): string | null {
  const primera = valor?.split(',')[0]?.trim();
  return primera || null;
}

/**
 * En Vercel la plataforma sobrescribe x-vercel-forwarded-for / x-real-ip.
 * Fuera de Vercel no se lee X-Forwarded-For: el cliente puede inventarlo.
 */
export function ipDePeticion(headers: Headers): string {
  if (process.env.VERCEL) {
    return primeraIp(headers.get('x-vercel-forwarded-for'))
      || headers.get('x-real-ip')?.trim()
      || 'desconocida';
  }
  return 'local';
}

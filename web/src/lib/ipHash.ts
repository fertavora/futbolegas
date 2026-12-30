import { createHmac } from 'node:crypto';

const SAL_DESARROLLO = 'futbolegas-encuesta-dev';
let avisoSal = false;

function salIp(): string {
  const sal = process.env.ENCUESTA_IP_SALT?.trim();
  if (sal) return sal;
  if (!avisoSal) {
    avisoSal = true;
    console.warn('ENCUESTA_IP_SALT no está definida; se usa la sal de desarrollo');
  }
  return SAL_DESARROLLO;
}

export function hashIp(ip: string): string {
  return createHmac('sha256', salIp()).update(ip.trim() || 'desconocida').digest('hex');
}

function primeraIp(valor: string | null): string | null {
  const primera = valor?.split(',')[0]?.trim();
  return primera || null;
}

/** En Vercel, x-real-ip o el primer valor de x-forwarded-for. */
export function ipDePeticion(headers: Headers): string {
  return headers.get('x-real-ip')?.trim()
    || primeraIp(headers.get('x-forwarded-for'))
    || 'desconocida';
}

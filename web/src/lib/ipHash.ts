import { createHash } from 'node:crypto';

export function hashIp(ip: string): string {
  return createHash('sha256').update(ip.trim() || 'desconocida').digest('hex');
}

export function ipDePeticion(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const primera = forwarded.split(',')[0]?.trim();
    if (primera) return primera;
  }
  return headers.get('x-real-ip')?.trim() || 'desconocida';
}

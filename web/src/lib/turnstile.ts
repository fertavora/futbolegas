function siteKey(): string {
  return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || '';
}

function secretKey(): string {
  return process.env.TURNSTILE_SECRET_KEY?.trim() || '';
}

/** Las dos vacías: local sin captcha. Una sola: configuración incompleta. */
export function turnstileEstado(): 'omitido' | 'activo' | 'incompleto' {
  const site = Boolean(siteKey());
  const secret = Boolean(secretKey());
  if (!site && !secret) return 'omitido';
  if (site && secret) return 'activo';
  return 'incompleto';
}

export function turnstileSiteKeyPublica(): string {
  return turnstileEstado() === 'omitido' ? '' : siteKey();
}

export async function verificarTurnstile(token: unknown, ip: string): Promise<boolean> {
  const estado = turnstileEstado();
  if (estado === 'omitido') return true;
  if (estado === 'incompleto') return false;
  if (typeof token !== 'string' || !token.trim()) return false;

  const cuerpo = new URLSearchParams();
  cuerpo.set('secret', secretKey());
  cuerpo.set('response', token.trim());
  if (ip && ip !== 'desconocida') cuerpo.set('remoteip', ip);

  const respuesta = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: cuerpo,
  });
  if (!respuesta.ok) return false;
  const json = await respuesta.json() as { success?: boolean };
  return json.success === true;
}

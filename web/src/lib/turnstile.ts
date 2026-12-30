export function turnstileConfigurado(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()
    && process.env.TURNSTILE_SECRET_KEY?.trim(),
  );
}

export async function verificarTurnstile(token: unknown, ip: string): Promise<boolean> {
  if (!turnstileConfigurado()) return true;
  if (typeof token !== 'string' || !token.trim()) return false;

  const cuerpo = new URLSearchParams();
  cuerpo.set('secret', process.env.TURNSTILE_SECRET_KEY!.trim());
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

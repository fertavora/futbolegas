import type { Page } from '@playwright/test';

const TAMANO_COOKIE = 3180;

function trozosDeCookie(nombre: string, valor: string) {
  const codificado = encodeURIComponent(valor);
  if (codificado.length <= TAMANO_COOKIE) return [{ name: nombre, value: valor }];

  const partes: string[] = [];
  let resto = codificado;
  while (resto.length > 0) {
    let cabeza = resto.slice(0, TAMANO_COOKIE);
    const escape = cabeza.lastIndexOf('%');
    if (escape > TAMANO_COOKIE - 3) cabeza = cabeza.slice(0, escape);
    let texto = '';
    while (cabeza.length > 0) {
      try {
        texto = decodeURIComponent(cabeza);
        break;
      } catch {
        cabeza = cabeza.slice(0, -3);
      }
    }
    partes.push(texto);
    resto = resto.slice(cabeza.length);
  }
  return partes.map((value, indice) => ({ name: `${nombre}.${indice}`, value }));
}

export async function aplicarSesion(page: Page, email: string, password: string) {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !supabaseUrl) {
    throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY');
  }

  const respuesta = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });
  if (!respuesta.ok) {
    throw new Error(`No se pudo abrir la sesión de prueba (${respuesta.status})`);
  }
  const sesion = await respuesta.json();
  const host = new URL(supabaseUrl).hostname.split('.')[0];
  const valor = `base64-${Buffer.from(JSON.stringify(sesion)).toString('base64url')}`;
  const url = process.env.BASE_URL || 'http://localhost:6300';
  await page.context().clearCookies();
  await page.context().addCookies(
    trozosDeCookie(`sb-${host}-auth-token`, valor).map((cookie) => ({
      name: cookie.name,
      value: cookie.value,
      url,
      httpOnly: false,
      secure: url.startsWith('https://'),
      sameSite: 'Lax' as const,
    })),
  );
  await page.context().addCookies([{
    name: 'futbolegas_grupo',
    value: 'ex-compis-uni',
    url,
    httpOnly: false,
    secure: url.startsWith('https://'),
    sameSite: 'Lax' as const,
  }]);
}

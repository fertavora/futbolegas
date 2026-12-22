import type { Page } from '@playwright/test';
import { sesionDePrueba } from './partidoDePrueba';

const TAMANO_COOKIE = 3180;

// Misma partición que @supabase/ssr: el valor cabe en una cookie o se parte en .0, .1…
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
  return partes.map((value, i) => ({ name: `${nombre}.${i}`, value }));
}

async function entrarComoAdmin(page: Page) {
  const sesion = await sesionDePrueba();
  const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split('.')[0];
  const valor = `base64-${Buffer.from(JSON.stringify(sesion)).toString('base64url')}`;
  const url = process.env.BASE_URL || 'http://localhost:6300';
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
}

export async function altaJugadorDePrueba(page: Page, nombre: string, dorsal: number) {
  await entrarComoAdmin(page);
  return page.request.post('/api/jugadores', {
    data: {
      nombre,
      dorsal,
      posicion_principal: 'defensa',
      nivel: 'paquete',
    },
  });
}

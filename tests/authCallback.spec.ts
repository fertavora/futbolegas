import { expect, test } from '@playwright/test';

test('el callback redirige al origen público cuando hay proxy', { tag: '@smoke' }, async ({ request, baseURL }) => {
  await test.step('x-forwarded-host y x-forwarded-proto marcan el destino', async () => {
    const response = await request.get('/auth/callback', {
      maxRedirects: 0,
      headers: {
        'x-forwarded-host': ' qa.example.com , 0.0.0.0:6300',
        'x-forwarded-proto': 'https, http',
      },
    });
    expect(response.status(), 'El callback responde con redirección').toBe(307);
    expect(response.headers()['location'], 'La redirección sale por el dominio público').toBe(
      'https://qa.example.com/acceso-jugadores',
    );
  });

  await test.step('un host no válido no sale en la redirección', async () => {
    const response = await request.get('/auth/callback', {
      maxRedirects: 0,
      headers: {
        'x-forwarded-host': 'evil.example/phishing',
        'x-forwarded-proto': 'https',
      },
    });
    expect(response.status(), 'Un host mal formado también redirige').toBe(307);
    expect(baseURL, 'BASE_URL define el origen local').toBeTruthy();
    const destino = new URL(response.headers()['location'] ?? '');
    expect(destino.pathname, 'Sigue yendo al acceso de jugadores').toBe('/acceso-jugadores');
    expect(destino.hostname, 'No adopta el host inyectado').toBe(new URL(baseURL!).hostname);
  });

  await test.step('sin esas cabeceras el origen local no cambia', async () => {
    expect(baseURL, 'BASE_URL define el origen local').toBeTruthy();
    const response = await request.get('/auth/callback', { maxRedirects: 0 });
    expect(response.status(), 'Sin proxy también redirige').toBe(307);
    expect(response.headers()['location'], 'En local el destino es el del servidor').toBe(
      new URL('/acceso-jugadores', baseURL!).href,
    );
  });
});

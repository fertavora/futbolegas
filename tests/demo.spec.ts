import { expect, test } from '@playwright/test';
import { irA } from './helpers/irA';

test('Sin sesión, un grupo pide acceso y no muestra datos', async ({ page }) => {
  await test.step('la ruta de grupo redirige al acceso', async () => {
    await page.goto('/g/ex-compis-uni');
    await expect(page, 'Sin sesión no se abre el grupo').toHaveURL(/\/acceso-jugadores/);
    await expect(page.getByTestId('tituloAccesoJugadores'), 'Se ve la pantalla de acceso').toBeVisible();
    await expect(page.getByTestId('barraInferior'), 'Sin grupo no hay barra inferior').toHaveCount(0);
    await expect(page.getByTestId('linkAccesoAdmin'), 'No hay enlace visible a /login').toHaveCount(0);
  });
});

test('La demo abre sesión de ejemplo, muestra la franja y Crear mi grupo vuelve al inicio', { tag: '@smoke' }, async ({ page }) => {
  await test.step(' /demo entra en un grupo de ejemplo', async () => {
    await irA(page, '/demo');
    await expect(page, 'La demo aterriza en un grupo').toHaveURL(/\/g\/[a-z0-9-]+/);
    await expect(page.getByTestId('franjaDemo'), 'La franja de demo está visible').toBeVisible();
    await expect(page.getByTestId('franjaDemoTexto'), 'El aviso de datos de ejemplo está visible').toHaveText(
      'Estás viendo una demo. Los datos son de ejemplo.',
    );
    await expect(page.getByTestId('botonCrearMiGrupo'), 'El botón Crear mi grupo está visible').toBeVisible();
    await expect(page.getByTestId('barraInferior'), 'Con sesión de demo y grupo sí hay barra inferior').toBeVisible();
  });

  await test.step('la cuenta demo solo ve un grupo', async () => {
    await irA(page, '/mis-grupos');
    await expect(page.getByTestId('listaMisGrupos'), 'La lista de grupos está visible').toBeVisible();
    await expect(page.getByTestId('listaMisGrupos').locator('li'), 'La demo pertenece a un solo grupo').toHaveCount(1);
  });

  await test.step('Crear mi grupo cierra la demo y abre el inicio de la app', async () => {
    await irA(page, '/demo');
    await page.getByTestId('botonCrearMiGrupo').click();
    await expect(page, 'Crear mi grupo lleva al acceso').toHaveURL(/\/acceso-jugadores/);
    await expect(page.getByTestId('franjaDemo'), 'Tras salir ya no está la franja').toHaveCount(0);
  });
});

import { expect, test } from '@playwright/test';
import { cuentaJugadorPrincipal } from './helpers/cuentasJugador';
import { aplicarSesion } from './helpers/sesionNavegador';
import { irA } from './helpers/irA';

test('en escritorio la clasificación enseña el sistema y oculta la columna S', { tag: '@smoke' }, async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  await aplicarSesion(page, admin.email, admin.password);
  const alta = await page.request.post('/api/grupos', {
    data: {
      nombre: `Desk ${Date.now().toString(36)}`,
      cupo_titulares: 16,
      camisetas: [
        { nombre: 'Negro', color: '#18181B' },
        { nombre: 'Blanco', color: '#FFFFFF' },
      ],
      puntos_victoria: 4,
      puntos_empate: 2,
      puntos_derrota: 0,
    },
  });
  expect(alta.ok(), 'Se crea el grupo de escritorio').toBeTruthy();
  const creado = await alta.json() as { slug?: string };
  expect(creado.slug, 'El grupo de escritorio tiene slug').toBeTruthy();

  await irA(page, `/g/${creado.slug}/clasificacion`);
  await expect(page.getByTestId('textoSistemaPuntos'), 'Escritorio muestra los puntos del grupo creado').toHaveText('Victoria 4 · Empate 2 · Derrota 0', { timeout: 20000 });
  await expect(page.getByTestId('enlaceCambiarPuntos'), 'El admin ve Cambiar en escritorio').toBeVisible();
  const cabecera = page.getByTestId('headerTableClasificacion');
  await expect(cabecera.getByText('Sancionados', { exact: true }), 'Escritorio ya no muestra Sancionados').toHaveCount(0);
  await expect(cabecera.getByText('S', { exact: true }), 'Escritorio ya no muestra la sigla S').toHaveCount(0);
  await page.getByTestId('botonComoSePuntua').click();
  await expect(page.getByTestId('hojaComoSePuntua'), 'El icono abre la hoja de puntuación').toBeVisible();
});

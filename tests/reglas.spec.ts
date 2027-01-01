import { expect, test } from '@playwright/test';
import { cuentaJugadorPrincipal } from './helpers/cuentasJugador';
import { aplicarSesion } from './helpers/sesionNavegador';
import { irA } from './helpers/irA';
import { HeaderPage } from './pageobjects';

test('la ruta antigua de reglas abre la hoja de puntuación', async ({ page }) => {
  const jugador = cuentaJugadorPrincipal();
  await aplicarSesion(page, jugador.email, jugador.password);
  const header = new HeaderPage(page);

  await irA(page, '/clasificacion');
  await expect(page.getByTestId('clasificacionTable'), 'La clasificación carga').toBeVisible({ timeout: 20000 });
  await header.abrirMenu();
  await expect(header.menuReglas, 'El menú de la cuenta ya no ofrece Reglas').toHaveCount(0);
  await page.keyboard.press('Escape');

  await irA(page, '/reglas');
  await expect(page, 'La ruta antigua lleva a la clasificación del grupo').toHaveURL(/\/clasificacion\?como-se-puntua=1/, { timeout: 20000 });
  await expect(page.getByTestId('hojaComoSePuntua'), 'La hoja ¿Cómo se puntúa? queda abierta').toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('tituloComoSePuntua'), 'La hoja explica cómo se puntúa').toBeVisible();

  await test.step('cerrar la hoja quita el query y no la reabre al volver a la temporada activa', async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('hojaComoSePuntua'), 'La hoja se cierra').toHaveCount(0);
    await expect(page, 'Al cerrar desaparece como-se-puntua').not.toHaveURL(/como-se-puntua=1/);
    const opciones = page.getByTestId('season-option');
    await page.getByTestId('season-selector').click();
    await expect(opciones.first(), 'El selector lista temporadas').toBeVisible();
    const total = await opciones.count();
    if (total > 1) {
      await opciones.nth(1).click();
      await expect(page.getByTestId('clasificacionTable'), 'La otra temporada carga').toBeVisible({ timeout: 20000 });
      await page.getByTestId('season-selector').click();
      await opciones.nth(0).click();
      await expect(page.getByTestId('textoSistemaPuntos'), 'Vuelve la línea de la temporada activa').toBeVisible({ timeout: 20000 });
      await expect(page.getByTestId('hojaComoSePuntua'), 'La hoja no se reabre sola').toHaveCount(0);
    } else {
      await page.keyboard.press('Escape');
    }
  });
});

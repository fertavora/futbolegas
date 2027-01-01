import { expect, test } from '@playwright/test';
import { cuentaJugadorPrincipal } from './helpers/cuentasJugador';
import { aplicarSesion } from './helpers/sesionNavegador';
import { irA } from './helpers/irA';
import { HeaderPage } from './pageobjects';

test('en escritorio el menú de la cuenta ya no ofrece Reglas', { tag: '@smoke' }, async ({ page }) => {
  const jugador = cuentaJugadorPrincipal();
  await aplicarSesion(page, jugador.email, jugador.password);
  const header = new HeaderPage(page);

  await irA(page, '/clasificacion');
  await expect(page.getByTestId('clasificacionTable'), 'La clasificación de escritorio carga').toBeVisible({ timeout: 20000 });
  await header.abrirMenu();
  await expect(header.menuCuenta, 'El avatar abre el menú').toBeVisible();
  await expect(header.menuReglas, 'Reglas ya no está en el menú de escritorio').toHaveCount(0);
  await expect(header.menuMiPerfil, 'Mi perfil sigue en el menú').toBeVisible();
});

test('en escritorio la ruta antigua de reglas abre la hoja de puntuación', { tag: '@smoke' }, async ({ page }) => {
  const jugador = cuentaJugadorPrincipal();
  await aplicarSesion(page, jugador.email, jugador.password);

  await irA(page, '/reglas');
  await expect(page, 'La ruta antigua lleva a la clasificación').toHaveURL(/\/clasificacion\?como-se-puntua=1/, { timeout: 20000 });
  await expect(page.getByTestId('hojaComoSePuntua'), 'La hoja ¿Cómo se puntúa? queda abierta').toBeVisible({ timeout: 20000 });
});

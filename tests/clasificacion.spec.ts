import { test, expect } from '@playwright/test';
import { ClasificacionPage } from './pageobjects/ClasificacionPage';

test.describe('Clasificacion', () => {
  let clasificacion: ClasificacionPage;

  test.beforeEach(async ({ page }) => {
    clasificacion = new ClasificacionPage(page);
    await clasificacion.goto();
    await clasificacion.isReady();
  });

  test('muestra la tabla con jugadores', { tag: '@smoke' }, async () => {
    await test.step('la tabla tiene al menos una fila', async () => {
      const count = await clasificacion.jugadorRow.count();
      expect(count, 'La tabla de clasificación debe tener al menos un jugador').toBeGreaterThan(0);
    });
  });

  test('SeasonSelector - visible y con temporada seleccionada por defecto', async () => {
    await test.step('el selector es visible', async () => {
      await expect(clasificacion.seasonSelector, 'El SeasonSelector debe estar visible').toBeVisible();
    });

    await test.step('hay al menos una temporada disponible', async () => {
      await clasificacion.openSeasonSelector();
      const count = await clasificacion.seasonOptions.count();
      expect(count, 'Debe haber al menos una temporada en el selector').toBeGreaterThanOrEqual(1);
      await clasificacion.page.keyboard.press('Escape');
    });

    await test.step('hay una temporada seleccionada por defecto', async () => {
      const selected = await clasificacion.seasonSelector.innerText();
      expect(selected, 'El selector debe tener una temporada seleccionada por defecto').not.toBe('');
    });
  });

  test('SeasonSelector - al cambiar temporada recarga la tabla', async () => {
    await clasificacion.openSeasonSelector();
    const count = await clasificacion.seasonOptions.count();
    if (count < 2) {
      await clasificacion.page.keyboard.press('Escape');
      return;
    }

    const [response] = await Promise.all([
      clasificacion.page.waitForResponse(res =>
        res.url().includes('/api/clasificacion') && res.status() === 200
      ),
      clasificacion.seasonOptions.nth(1).click(),
    ]);

    await test.step('la API respondió exitosamente', async () => {
      expect(response.ok(), 'La API /api/clasificacion debe responder con éxito').toBe(true);
    });

    await test.step('la tabla sigue visible con filas', async () => {
      await clasificacion.clasificacionTable.waitFor();
      const count = await clasificacion.jugadorRow.count();
      expect(count, 'La tabla debe seguir teniendo filas tras el cambio de temporada').toBeGreaterThan(0);
    });
  });
});

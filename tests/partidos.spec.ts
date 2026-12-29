import { test, expect } from '@playwright/test';
import { PartidosPage } from './pageobjects/PartidosPage';
import { aplicarSesion } from './helpers/sesionNavegador';
import { cuentaJugadorSinAdmin } from './helpers/cuentasJugador';

test.describe('Partidos', () => {
  let partidos: PartidosPage;

  test.beforeEach(async ({ page }) => {
    const cuenta = cuentaJugadorSinAdmin();
    await aplicarSesion(page, cuenta.email, cuenta.password);
    partidos = new PartidosPage(page);
    await partidos.goto();
    await partidos.isReady();
  });

  test('carga la página con la temporada actual', { tag: '@smoke' }, async () => {
    await test.step('el selector es visible', async () => {
      await expect(partidos.seasonSelector, 'El SeasonSelector debe estar visible').toBeVisible();
    });

    await test.step('hay al menos una temporada disponible', async () => {
      await partidos.openSeasonSelector();
      const count = await partidos.seasonOptions.count();
      expect(count, 'Debe haber al menos una temporada en el selector').toBeGreaterThanOrEqual(1);
      await partidos.page.keyboard.press('Escape');
    });

    await test.step('hay una temporada seleccionada por defecto', async () => {
      const selected = await partidos.seasonSelector.innerText();
      expect(selected, 'El selector debe tener una temporada seleccionada por defecto').not.toBe('');
    });
  });

  test('SeasonSelector - al cambiar temporada recarga los partidos', async () => {
    await partidos.openSeasonSelector();
    const count = await partidos.seasonOptions.count();
    if (count < 2) {
      await partidos.page.keyboard.press('Escape');
      return;
    }

    const headingBefore = await partidos.heading.innerText();

    const { data: temporadas } = await (await partidos.page.request.get('/api/temporadas')).json();
    const targetLabel = (await partidos.seasonOptions.nth(1).innerText()).trim();
    const targetSeason = temporadas.find((t: { nombre: string }) => t.nombre === targetLabel);

    const [partidosResponse] = await Promise.all([
      partidos.page.waitForResponse(res =>
        res.url().includes('/api/partidos') && res.status() === 200
      ),
      partidos.seasonOptions.nth(1).click(),
    ]);

    await test.step('la API respondió exitosamente', async () => {
      expect(partidosResponse.ok(), 'La API /api/partidos debe responder con éxito').toBe(true);
    });

    await test.step('el heading muestra la nueva temporada', async () => {
      const headingAfter = await partidos.heading.innerText();
      expect(headingAfter, 'El título de la página debe cambiar al seleccionar otra temporada').not.toBe(headingBefore);
    });

    await test.step('los partidos pertenecen al rango de la temporada seleccionada', async () => {
      const { data: partidosData } = await partidosResponse.json();
      expect(partidosData.length, 'La temporada seleccionada debe tener al menos un partido').toBeGreaterThan(0);
      for (const partido of partidosData) {
        const fecha = partido.fecha.split('T')[0];
        expect(fecha >= targetSeason.fecha_inicio, `La fecha ${fecha} debe ser >= ${targetSeason.fecha_inicio}`).toBe(true);
        expect(targetSeason.fecha_fin == null || fecha <= targetSeason.fecha_fin, `La fecha ${fecha} no pasa del fin de temporada`).toBe(true);
      }
    });
  });
});

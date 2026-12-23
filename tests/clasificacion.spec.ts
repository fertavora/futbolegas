import { test, expect } from '@playwright/test';
import { ClasificacionPage } from './pageobjects/ClasificacionPage';
import { cuentaJugadorPrincipal } from './helpers/cuentasJugador';
import { aplicarSesion } from './helpers/sesionNavegador';

test.describe('Clasificacion', () => {
  let clasificacion: ClasificacionPage;

  test.beforeEach(async ({ page }) => {
    const cuenta = cuentaJugadorPrincipal();
    await aplicarSesion(page, cuenta.email, cuenta.password);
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

test('un grupo nuevo no hereda puntos de partidos de otro grupo', async ({ page }) => {
  const cuenta = cuentaJugadorPrincipal();
  await aplicarSesion(page, cuenta.email, cuenta.password);

  const perfil = await page.request.get('/api/perfil');
  expect(perfil.ok(), 'La sesión de prueba tiene ficha').toBeTruthy();
  const ficha = await perfil.json() as { id?: number; data?: { id?: number } };
  const jugadorId = ficha.id ?? ficha.data?.id;
  expect(jugadorId, 'La ficha de la sesión tiene id').toBeTruthy();

  const grupos = await page.request.get('/api/grupos');
  expect(grupos.ok(), 'La sesión lista sus grupos').toBeTruthy();
  const lista = await grupos.json() as { data?: { slug: string }[] };
  let grupoOrigen: string | null = null;
  for (const grupo of lista.data ?? []) {
    const origen = await page.request.get('/api/clasificacion', {
      headers: { 'x-grupo-slug': grupo.slug },
    });
    if (!origen.ok()) continue;
    const filasOrigen = (await origen.json() as { data?: { id: number; jugados: number }[] }).data ?? [];
    const propiaOrigen = filasOrigen.find((fila) => fila.id === jugadorId);
    if (propiaOrigen && propiaOrigen.jugados > 0) {
      grupoOrigen = grupo.slug;
      break;
    }
  }
  expect(grupoOrigen, 'Hay un grupo donde el jugador ya tiene partidos jugados').toBeTruthy();

  const sufijo = Date.now().toString(36);
  const alta = await page.request.post('/api/grupos', {
    data: {
      nombre: `Clasif ${sufijo}`,
      cupo_titulares: 16,
      camisetas: [
        { nombre: 'Negro', color: '#18181B' },
        { nombre: 'Blanco', color: '#FFFFFF' },
      ],
      dia_semana: 'martes',
      hora_habitual: '21:30',
    },
  });
  expect(alta.ok(), 'Se crea el grupo nuevo').toBeTruthy();
  const creado = await alta.json() as { slug?: string };
  expect(creado.slug, 'El grupo nuevo tiene slug').toBeTruthy();

  await test.step('la clasificación del grupo nuevo deja a cero al jugador con historial', async () => {
    const nueva = await page.request.get('/api/clasificacion', {
      headers: { 'x-grupo-slug': creado.slug! },
    });
    expect(nueva.ok(), 'La clasificación del grupo nuevo responde').toBeTruthy();
    const filas = (await nueva.json() as { data?: { id: number; jugados: number; puntos: number; ganados: number; empatados: number; perdidos: number }[] }).data ?? [];
    expect(filas.length, 'El grupo nuevo lista a sus miembros').toBeGreaterThan(0);
    for (const fila of filas) {
      expect(fila.puntos, 'Un grupo sin partidos no suma puntos de otro grupo').toBe(0);
      expect(fila.jugados, 'Un grupo sin partidos no cuenta jugados de otro grupo').toBe(0);
      expect(fila.ganados, 'Ganados queda a cero').toBe(0);
      expect(fila.empatados, 'Empatados queda a cero').toBe(0);
      expect(fila.perdidos, 'Perdidos queda a cero').toBe(0);
    }
    const propiaNueva = filas.find((fila) => fila.id === jugadorId);
    expect(propiaNueva, 'El jugador con historial aparece en el grupo nuevo').toBeTruthy();
  });

  await test.step('la ficha del grupo nuevo no lista partidos de otro grupo', async () => {
    const partidos = await page.request.get(`/api/jugadores/${jugadorId}/alineaciones`, {
      headers: { 'x-grupo-slug': creado.slug! },
    });
    expect(partidos.ok(), 'La ficha del grupo nuevo responde').toBeTruthy();
    const cuerpo = await partidos.json() as { data?: unknown[] };
    expect(cuerpo.data ?? [], 'Sin partidos en el grupo nuevo la ficha no arrastra otros grupos').toHaveLength(0);
  });
});

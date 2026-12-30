import { expect, test } from './fixtures/baseFixture';
import { type ClasificacionPage } from './pageobjects/ClasificacionPage';
import { type UltimoPartidoPage } from './pageobjects/UltimoPartidoPage';
import { rutaGrupo } from './helpers/grupoPrueba';

test('Home - Próximo partido', { tag: '@smoke' }, async ({ homePage }) => {
  const tarjeta = homePage.divProximoPartido;
  const vacio = homePage.proximoPartidoVacio;

  await test.step('la zona del próximo partido termina de cargar', async () => {
    await expect(vacio.or(tarjeta), 'Se ve la tarjeta del próximo partido o el estado vacío').toBeVisible();
  });

  if (await tarjeta.count()) {
    await test.step('la tarjeta compacta enlaza al partido sin hrs.', async () => {
      await expect(tarjeta, 'La tarjeta es el enlace al próximo partido').toHaveAttribute('href', rutaGrupo('/proximoPartido'));
      await expect(homePage.proximoPartidoKicker, 'El eyebrow nombra el próximo partido').toContainText('Próximo partido');
      await expect(homePage.proximoPartidoCuando, 'La fecha y la hora van en una línea, sin hrs.').not.toContainText('hrs.');
      await expect(homePage.proximoPartidoEstado, 'La tercera línea muestra el estado o la llamada a la acción').toBeVisible();
    });
    return;
  }

  await test.step('sin partido programado la tarjeta no es un enlace', async () => {
    await expect(homePage.proximoPartidoKicker, 'El eyebrow del vacío es Próximo partido').toHaveText('Próximo partido');
    await expect(homePage.proximoPartidoVacioTexto, 'El vacío explica que no hay partido').toHaveText('Todavía no hay partido programado');
    await expect(tarjeta, 'El vacío no es clicable').toHaveCount(0);
  });
});

test('Home - Último Partido', { tag: '@smoke' }, async ({ homePage }) => {
  const ultimoPartido: UltimoPartidoPage = await homePage.clickUltimoPartido();

  await test.step('el resultado del partido es visible', async () => {
    await expect(ultimoPartido.resultado, 'El card del último partido debe estar visible').toBeVisible();
  });

  await test.step('el campo es visible', async () => {
    await expect(ultimoPartido.campo, 'El campo de juego debe estar visible').toBeVisible();
  });

  await test.step('la URL es la ficha de ese partido', async () => {
    await expect(homePage.page, 'La ficha cuelga de /partidoDetalle').toHaveURL(/\/partidoDetalle\/\d+/);
    await expect(homePage.page.getByTestId('partido-detalle'), 'La ficha del partido está montada').toBeVisible();
  });
});

test('Home - Clasificación', async ({ homePage }) => {
  const clasificacion: ClasificacionPage = await homePage.clickClasificacion();

  await test.step('la tabla de clasificación carga con jugadores', async () => {
    await clasificacion.clasificacionTable.waitFor();
    const jugadoresRows = await clasificacion.jugadorRow.count();
    expect(jugadoresRows, 'La clasificación debe tener al menos un jugador').toBeGreaterThan(0);
  });
});

test('Menu - Jugadores', { tag: '@smoke' }, async ({ homePage }) => {
  await test.step('navegar a jugadores desde la barra de navegación', async () => {
    await homePage.header.linkJugadores.click();
  });

  await test.step('la URL corresponde a la página de jugadores', async () => {
    await expect(homePage.page, 'La URL debe contener /jugadores').toHaveURL(/\/jugadores$/);
  });

  await test.step('la plantilla pública lista jugadores sin fijar nombres ni orden', async () => {
    const tabla = homePage.page.getByTestId('jugadores-table');
    await expect(tabla, 'La tabla de jugadores está visible').toBeVisible();
    const filas = await homePage.page.getByTestId('jugadores-row').count();
    expect(filas, 'La plantilla pública tiene al menos un jugador').toBeGreaterThan(0);
  });
});

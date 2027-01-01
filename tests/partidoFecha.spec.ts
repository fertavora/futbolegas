import { expect, test } from './fixtures/baseFixture';
import { borrarPartidosDesde } from './helpers/partidoDePrueba';
import { AdministracionPage, type ProximoPartidoPage } from './pageobjects';
import { nowInLeagueTimezone, toLocalISOString } from '@/lib/dateUtils';

// Day-of-month that exists in current + next month grids.
const FUTURE_DAY = 15;
const HORA_CREAR = '19:00';
const HORA_EDITAR = '20:30';

const cleanFuturePartidos = async () => {
  const today = nowInLeagueTimezone().slice(0, 10);
  await borrarPartidosDesde(today);
};

test.describe.serial('Partido - fecha y hora', () => {
  test.beforeAll(cleanFuturePartidos);
  test.afterAll(cleanFuturePartidos);

  test('Crear partido con fecha y hora respeta valor seleccionado', async ({ homePage }) => {
    const admin: AdministracionPage = await homePage.gotoAdministracion();
    await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);

    await test.step('el date picker está disponible tras el login', async () => {
      await admin.abrirPartido();
      await expect(admin.buttonDatePickerTrigger.or(admin.proximoPartidoHora), 'El botón del date picker o la hora deben estar visibles').toBeVisible();
    });

    await test.step('crear partido con día y hora especificados', async () => {
      await admin.crearPartido(FUTURE_DAY, HORA_CREAR);
    });

    await test.step('el próximo partido muestra la hora correcta', async () => {
      await expect(admin.proximoPartidoHora, 'La hora del próximo partido debe ser visible').toBeVisible();
      await expect(admin.proximoPartidoHora, `La hora debe ser ${HORA_CREAR}`).toHaveText(`${HORA_CREAR} hrs.`);
    });

    await test.step('el próximo partido muestra el día correcto', async () => {
      await expect(admin.proximoPartidoFecha, `La fecha debe contener el día ${FUTURE_DAY}`).toContainText(String(FUTURE_DAY));
    });
  });

  test('Editar hora del partido respeta valor seleccionado', async ({ homePage }) => {
    // Re-login: each test has its own context.
    const admin: AdministracionPage = await homePage.gotoAdministracion();
    await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);

    await test.step('esperar navegación post-login a /administracion', async () => {
      await homePage.page.waitForURL('**/administracion');
      await admin.abrirPartido();
      await expect(admin.buttonDatePickerTrigger.or(admin.proximoPartidoHora), 'Debe verse el date picker o la hora del partido').toBeVisible();
    });

    await test.step('asegurar que existe un partido futuro', async () => {
      // Ensure a future partido exists — create via API if the previous test didn't run.
      const noPartido = homePage.page.getByText('No hay ningún partido programado');
      if (await noPartido.isVisible()) {
        const future = new Date();
        future.setDate(FUTURE_DAY);
        if (future <= new Date()) future.setMonth(future.getMonth() + 1);
        await homePage.page.context().request.post('/api/partidos', {
          data: { date: toLocalISOString(future) },
        });
        await homePage.page.reload();
      }
      await expect(admin.proximoPartidoHora, 'La hora del próximo partido debe ser visible').toBeVisible();
    });

    await test.step('el admin cambia la hora desde administración', async () => {
      await expect(admin.buttonCambiarFecha, 'En administración se sigue pudiendo cambiar la fecha').toBeVisible();
      await admin.cambiarHora(FUTURE_DAY, HORA_EDITAR);
      await expect(admin.proximoPartidoHora, `La hora editada debe ser ${HORA_EDITAR}`).toHaveText(`${HORA_EDITAR} hrs.`);
    });

    await test.step('el próximo partido muestra la hora y deja editarla si no hay equipos', async () => {
      await homePage.page.getByTestId('linkInicio').click();
      await homePage.isReady();
      const proximo = await homePage.clickProximoPartido();
      await proximo.esperarSesion();
      await expect(proximo.hora, 'La hora del partido debe ser visible').toBeVisible();
      await expect(proximo.hora, `La hora editada debe ser ${HORA_EDITAR}`).toHaveText(HORA_EDITAR);
      await expect(proximo.fecha, 'La fecha protagonista no lleva hrs.').not.toContainText('hrs.');
      await expect(proximo.buttonEditarFecha, 'Sin equipos el admin puede editar la fecha').toBeVisible();
      await expect(proximo.buttonArmarEquipos, 'Sin el mínimo de titulares no se arma desde próximo partido').toHaveCount(0);
    });
  });

  test('Agregar jugador respeta el filtro de convocados en el buscador', async ({ homePage }) => {
    // Re-login: each test has its own context.
    const admin: AdministracionPage = await homePage.gotoAdministracion();
    await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);

    await test.step('esperar navegación post-login a /administracion', async () => {
      await homePage.page.waitForURL('**/administracion');
      await admin.abrirPartido();
      await expect(admin.buttonDatePickerTrigger.or(admin.proximoPartidoHora), 'Debe verse el date picker o la hora del partido').toBeVisible();
    });

    await test.step('asegurar que existe un partido futuro', async () => {
      // Ensure a future partido exists — create via API if running this test in isolation.
      const noPartido = homePage.page.getByText('No hay ningún partido programado');
      if (await noPartido.isVisible()) {
        const future = new Date();
        future.setDate(FUTURE_DAY);
        if (future <= new Date()) future.setMonth(future.getMonth() + 1);
        await homePage.page.context().request.post('/api/partidos', {
          data: { date: toLocalISOString(future) },
        });
        await homePage.page.reload();
      }
      await expect(admin.proximoPartidoHora, 'La hora del próximo partido debe ser visible').toBeVisible();
    });

    let proximo: ProximoPartidoPage;
    await test.step('navegar al próximo partido', async () => {
      await homePage.page.getByTestId('linkInicio').click();
      await homePage.isReady();
      proximo = await homePage.clickProximoPartido();
      await expect(proximo.buttonAgregarJugador, 'El botón para agregar jugador debe ser visible').toBeVisible();
    });

    await test.step('una búsqueda sin coincidencias muestra el estado vacío', async () => {
      await proximo.abrirBuscadorDeJugadores();
      await proximo.jugadorSearchInput.fill('zzz-jugador-inexistente');
      await expect(proximo.page.getByText('No se encontraron jugadores.'), 'Debe mostrarse el mensaje de sin resultados').toBeVisible();
      await expect(proximo.jugadorOptions, 'No debe haber opciones visibles').toHaveCount(0);
      await proximo.buttonCerrarAgregarJugador.click();
    });

    let nombreAgregado = '';
    await test.step('buscar un jugador por nombre completo devuelve una única coincidencia', async () => {
      await proximo.abrirBuscadorDeJugadores();
      const primeraOpcion = proximo.jugadorOptions.first();
      await primeraOpcion.waitFor();
      const nombreCompleto = (await primeraOpcion.innerText()).trim();

      await proximo.jugadorSearchInput.fill(nombreCompleto);
      await expect(proximo.jugadorOptions, `La búsqueda de "${nombreCompleto}" debe filtrar a una sola coincidencia`).toHaveCount(1);
      await expect(proximo.jugadorOptions.first(), 'La opción filtrada debe corresponder al jugador buscado').toHaveText(nombreCompleto);

      await proximo.jugadorOptions.first().click();
      await proximo.buttonConfirmarAgregarJugador.click();
      nombreAgregado = nombreCompleto;
    });

    await test.step('el jugador agregado aparece en la convocatoria', async () => {
      await expect(proximo.page.getByText(`${nombreAgregado} añadido como titular`), 'Debe mostrarse el toast de confirmación').toBeVisible();
      await expect(proximo.page.getByTestId('resumen-titulares'), 'El cupo de titulares debe pasar a 1').toHaveText('Titulares 1/16');
      await expect(proximo.page.getByText(nombreAgregado, { exact: false }).first(), 'El jugador agregado debe listarse en la convocatoria').toBeVisible();
    });

    await test.step('el jugador ya convocado desaparece de las opciones del buscador', async () => {
      await proximo.abrirBuscadorDeJugadores();
      const opcionesVisibles = await proximo.jugadorOptions.allInnerTexts();
      expect(opcionesVisibles.map((t) => t.trim()), `"${nombreAgregado}" no debe ofrecerse de nuevo, ya está convocado`).not.toContain(nombreAgregado);

      await proximo.jugadorSearchInput.fill(nombreAgregado);
      await expect(proximo.page.getByText('No se encontraron jugadores.'), 'Buscar al jugador ya convocado no debe arrojar resultados').toBeVisible();
      await proximo.buttonCerrarAgregarJugador.click();
    });
  });
});

import { expect, type Page } from '@playwright/test';
import { test } from './fixtures/baseFixture';
import { borrarFila, crearPartidoEnTemporada } from './helpers/partidoDePrueba';
import { AdministracionPage, ArmarEquiposPage } from './pageobjects';
import {
  ETIQUETA_ALGO_DESIGUALES,
  ETIQUETA_MUY_PAREJOS,
  UMBRAL_MUY_PAREJOS,
} from '@/lib/equilibrarEquipos';

type Jugador = { id: number; nombre: string };

// Creates a partido (dated on the first day of the season, so partidoFecha.spec.ts's
// "future partidos" cleanup running in another worker can't sweep it up mid-test) and
// convokes `cantidad` jugadores to it (all unassigned). Returns the partido id and the
// convoked jugadores, so tests can drive the UI by name.
const crearPartidoConConvocados = async (
  page: import('@playwright/test').Page,
  cantidad: number
): Promise<{ partidoId: number; jugadores: Jugador[] }> => {
  const partido = await crearPartidoEnTemporada(page);

  const jugadoresRes = await page.context().request.get('/api/jugadores');
  const { data: todosLosJugadores } = await jugadoresRes.json();
  const jugadores: Jugador[] = todosLosJugadores.slice(0, cantidad);

  for (const jugador of jugadores) {
    const res = await page.context().request.post(`/api/partidos/${partido.id}/alineaciones/${jugador.id}`);
    expect(res.ok(), `Convocar a ${jugador.nombre} debe responder OK`).toBeTruthy();
  }

  return { partidoId: partido.id, jugadores };
};

type LadoPartido = { id: number; nombre: string; color: string; camiseta: string | null };

async function ladosDelPartido(page: Page, partidoId: number): Promise<[LadoPartido, LadoPartido]> {
  const respuesta = await page.request.get(`/api/partidos/${partidoId}/alineaciones`);
  expect(respuesta.ok(), 'La ficha del partido responde').toBeTruthy();
  const partido = (await respuesta.json()).data.partido as { equipo1: LadoPartido; equipo2: LadoPartido };
  const lados = [partido.equipo1, partido.equipo2].sort((a, b) => a.id - b.id);
  expect(lados[0].id, 'El primer equipo es el de id más bajo').toBeLessThan(lados[1].id);
  expect(lados[0].color, 'El color del primer equipo es un hex').toMatch(/^#[0-9A-Fa-f]{6}$/);
  expect(lados[1].color, 'El color del segundo equipo es un hex').toMatch(/^#[0-9A-Fa-f]{6}$/);
  return [lados[0], lados[1]];
}

test.describe('Armar Equipos', () => {
  test('asignar, reasignar y desasignar por toque, con bloqueo al llegar a 8/8', async ({ homePage }) => {
    const admin: AdministracionPage = await homePage.gotoAdministracion();
    await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
    await homePage.page.waitForURL('**/administracion');
    // Espera a que /administracion termine de asentarse: si se navega inmediatamente
    // después de waitForURL, la transición client-side aún en curso puede cancelar
    // la siguiente navegación (page.goto a /armarEquipos).
    await expect(admin.buttonDatePickerTrigger.or(admin.proximoPartidoHora), 'El panel de administración debe terminar de cargar').toBeVisible();

    // 9 convocados: alcanza para llenar un equipo (8) y dejar 1 sin asignar.
    const { partidoId, jugadores } = await crearPartidoConConvocados(homePage.page, 9);
    const [primero, segundo] = await ladosDelPartido(homePage.page, partidoId);

    try {
      const armarEquipos = new ArmarEquiposPage(homePage.page);
      await armarEquipos.goto(partidoId);
      await armarEquipos.isReady();

      await test.step('sin 14 o 16 titulares no se puede generar', async () => {
        await expect(armarEquipos.buttonGenerar, 'Generar queda deshabilitado').toBeDisabled();
        await expect(armarEquipos.avisoCupo, 'El aviso explica el cupo').toHaveText('Necesitas 14 o 16 titulares para generarlos');
        await expect(armarEquipos.buttonOtra, 'Otra propuesta no se ofrece fuera de 14 o 16').toHaveCount(0);
      });

      await test.step('todos los convocados arrancan sin asignar', async () => {
        await expect(armarEquipos.playerRows, 'Deben listarse los 9 convocados').toHaveCount(9);
        await expect(armarEquipos.countDisponibles, 'Deben figurar 9 jugadores sin asignar').toHaveText('Sin asignar 9');
        await expect(armarEquipos.countDe(primero.id), 'El primer equipo arranca en 0/8').toHaveText(`${primero.nombre} 0/8`);
        await expect(armarEquipos.countDe(segundo.id), 'El segundo equipo arranca en 0/8').toHaveText(`${segundo.nombre} 0/8`);
        await expect(armarEquipos.buttonConfirm, 'Confirmar debe estar deshabilitado sin equipos armados').toBeDisabled();
      });

      const [primeroJugador, segundoJugador, ...resto] = jugadores;

      await test.step('un toque asigna al jugador al primer equipo', async () => {
        await armarEquipos.asignar(primeroJugador.nombre, primero.id);
        await expect(armarEquipos.countDisponibles, 'Debe bajar a 8 sin asignar').toHaveText('Sin asignar 8');
        await expect(armarEquipos.countDe(primero.id), 'El primer equipo debe subir a 1/8').toHaveText(`${primero.nombre} 1/8`);
        expect(await armarEquipos.equipoDe(primeroJugador.nombre), 'El jugador debe quedar en el primer equipo').toBe(primero.id);
        const icono = armarEquipos.filaDe(primeroJugador.nombre).locator(`[data-equipo-id="${primero.id}"] [data-testid="camiseta-equipo"]`);
        if (primero.camiseta) {
          await expect(icono, 'Si el equipo tiene PNG se usa esa camiseta').toHaveAttribute('data-src', primero.camiseta);
        } else {
          await expect(icono, 'Sin PNG se tiñe el SVG con el color del equipo').toHaveAttribute('data-color', primero.color.toLowerCase());
        }
      });

      await test.step('tocar el equipo activo desasigna al jugador', async () => {
        await armarEquipos.asignar(primeroJugador.nombre, primero.id);
        await expect(armarEquipos.countDisponibles, 'Debe volver a 9 sin asignar').toHaveText('Sin asignar 9');
        await expect(armarEquipos.countDe(primero.id), 'El primer equipo debe volver a 0/8').toHaveText(`${primero.nombre} 0/8`);
        expect(await armarEquipos.equipoDe(primeroJugador.nombre), 'El jugador no debe tener equipo').toBeNull();
      });

      await test.step('tocar el otro equipo reasigna directamente, sin pasar por disponible', async () => {
        await armarEquipos.asignar(primeroJugador.nombre, primero.id);
        await armarEquipos.asignar(primeroJugador.nombre, segundo.id);
        await expect(armarEquipos.countDisponibles, 'Sigue habiendo 8 sin asignar').toHaveText('Sin asignar 8');
        await expect(armarEquipos.countDe(primero.id), 'El primer equipo vuelve a 0/8').toHaveText(`${primero.nombre} 0/8`);
        await expect(armarEquipos.countDe(segundo.id), 'El segundo equipo sube a 1/8').toHaveText(`${segundo.nombre} 1/8`);
        expect(await armarEquipos.equipoDe(primeroJugador.nombre), 'El jugador queda en el segundo equipo').toBe(segundo.id);
        await armarEquipos.asignar(primeroJugador.nombre, segundo.id);
      });

      await test.step('al llegar a 8/8 se bloquea el botón de ese equipo para el resto', async () => {
        const ocho = [primeroJugador, segundoJugador, ...resto.slice(0, 6)];
        expect(ocho, 'Debe haber exactamente 8 jugadores para llenar un equipo').toHaveLength(8);
        for (const jugador of ocho) {
          await armarEquipos.asignar(jugador.nombre, primero.id);
        }
        await expect(armarEquipos.countDe(primero.id), 'El primer equipo debe quedar en 8/8').toHaveText(`${primero.nombre} 8/8`);

        const noveno = resto[6];
        await expect(
          armarEquipos.filaDe(noveno.nombre).locator(`[data-testid="armar-equipos-assign"][data-equipo-id="${primero.id}"]`),
          'El botón de ese equipo se deshabilita para quien no está ya en él',
        ).toBeDisabled();
      });

      await test.step('Confirmar sigue deshabilitado mientras quede alguien sin asignar', async () => {
        await expect(armarEquipos.countDisponibles, 'Debe quedar 1 sin asignar').toHaveText('Sin asignar 1');
        await expect(armarEquipos.buttonConfirm, 'Confirmar debe seguir deshabilitado').toBeDisabled();
      });

      await test.step('Borrar Equipos limpia toda la asignación', async () => {
        await armarEquipos.buttonReset.click();
        await expect(armarEquipos.countDisponibles, 'Debe volver a 9 sin asignar').toHaveText('Sin asignar 9');
        await expect(armarEquipos.countDe(primero.id), 'El primer equipo vuelve a 0/8').toHaveText(`${primero.nombre} 0/8`);
        await expect(armarEquipos.countDe(segundo.id), 'El segundo equipo vuelve a 0/8').toHaveText(`${segundo.nombre} 0/8`);
      });
    } finally {
      await borrarFila('partidos', partidoId);
    }
  });

  test('al confirmar y recargar, cada jugador mantiene el equipo real asignado', async ({ homePage }) => {
    const admin: AdministracionPage = await homePage.gotoAdministracion();
    await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
    await homePage.page.waitForURL('**/administracion');
    // Espera a que /administracion termine de asentarse: si se navega inmediatamente
    // después de waitForURL, la transición client-side aún en curso puede cancelar
    // la siguiente navegación (page.goto a /armarEquipos).
    await expect(admin.buttonDatePickerTrigger.or(admin.proximoPartidoHora), 'El panel de administración debe terminar de cargar').toBeVisible();

    const { partidoId, jugadores } = await crearPartidoConConvocados(homePage.page, 2);
    const [primero, segundo] = await ladosDelPartido(homePage.page, partidoId);
    const [dePrimero, deSegundo] = jugadores;

    try {
      const armarEquipos = new ArmarEquiposPage(homePage.page);
      await armarEquipos.goto(partidoId);
      await armarEquipos.isReady();

      await test.step('armar y confirmar los equipos', async () => {
        await armarEquipos.asignar(dePrimero.nombre, primero.id);
        await armarEquipos.asignar(deSegundo.nombre, segundo.id);
        await expect(armarEquipos.buttonConfirm, 'Confirmar debe habilitarse sin jugadores sin asignar').toBeEnabled();
        await armarEquipos.buttonConfirm.click();
        await expect(homePage.page.getByText('Equipos confirmados.'), 'Debe mostrarse el toast de confirmación').toBeVisible();
      });

      await test.step('recargar la página respeta el equipo real de cada jugador', async () => {
        await homePage.page.reload();
        await armarEquipos.isReady();
        await expect(armarEquipos.countDisponibles, 'No debe quedar nadie sin asignar').toHaveText('Sin asignar 0');
        await expect(armarEquipos.countDe(primero.id), 'El primer equipo mantiene 1/8').toHaveText(`${primero.nombre} 1/8`);
        await expect(armarEquipos.countDe(segundo.id), 'El segundo equipo mantiene 1/8').toHaveText(`${segundo.nombre} 1/8`);
        expect(await armarEquipos.equipoDe(dePrimero.nombre), 'Sigue en el equipo de id más bajo').toBe(primero.id);
        expect(await armarEquipos.equipoDe(deSegundo.nombre), 'Sigue en el otro equipo').toBe(segundo.id);
      });
    } finally {
      await borrarFila('partidos', partidoId);
    }
  });
});

const PUESTOS = ['DEF', 'MED', 'DEL'] as const;

async function mediaVisible(texto: string): Promise<number> {
  const coincidencia = texto.match(/Nivel medio (\d+),(\d)/);
  await expect(coincidencia, 'El nivel medio usa coma decimal').not.toBeNull();
  return Number(`${coincidencia![1]}.${coincidencia![2]}`);
}

async function assertRepartoEquilibrado(
  armarEquipos: ArmarEquiposPage,
  porLado: number,
  lados: [LadoPartido, LadoPartido],
) {
  const [primero, segundo] = lados;
  await expect(armarEquipos.countDisponibles, 'No queda nadie sin asignar').toHaveText('Sin asignar 0');
  await expect(armarEquipos.countDe(primero.id), 'El primer equipo tiene la mitad').toHaveText(`${primero.nombre} ${porLado}/8`);
  await expect(armarEquipos.countDe(segundo.id), 'El segundo equipo tiene la mitad').toHaveText(`${segundo.nombre} ${porLado}/8`);
  const nivelPrimero = armarEquipos.seccionDe(primero.id).getByTestId('armar-equipos-nivel-medio');
  const nivelSegundo = armarEquipos.seccionDe(segundo.id).getByTestId('armar-equipos-nivel-medio');
  await expect(nivelPrimero, 'El primer equipo muestra el nivel medio').toHaveText(/Nivel medio \d,\d/);
  await expect(nivelSegundo, 'El segundo equipo muestra el nivel medio').toHaveText(/Nivel medio \d,\d/);

  const puestosPrimero = await armarEquipos.seccionDe(primero.id).getByTestId('armar-equipos-puestos').innerText();
  const puestosSegundo = await armarEquipos.seccionDe(segundo.id).getByTestId('armar-equipos-puestos').innerText();
  for (const puesto of PUESTOS) {
    const leer = (texto: string) => {
      const coincidencia = texto.match(new RegExp(`${puesto}\\s+(\\d+)`));
      expect(coincidencia, `${puesto} figura en el resumen`).not.toBeNull();
      return Number(coincidencia![1]);
    };
    const diferencia = Math.abs(leer(puestosPrimero) - leer(puestosSegundo));
    expect(diferencia, `${puesto} no se desvía en más de un jugador`).toBeLessThanOrEqual(1);
  }

  const mediaPrimero = await mediaVisible(await nivelPrimero.innerText());
  const mediaSegundo = await mediaVisible(await nivelSegundo.innerText());
  const etiqueta = Math.abs(mediaPrimero - mediaSegundo) <= UMBRAL_MUY_PAREJOS
    ? ETIQUETA_MUY_PAREJOS
    : ETIQUETA_ALGO_DESIGUALES;
  await expect(armarEquipos.equilibrio, 'El pill sigue la diferencia de nivel medio').toHaveText(etiqueta);
  await expect(armarEquipos.porque, 'Hay una explicación plegada').toContainText('Por qué estos equipos');
  expect(await armarEquipos.notas.count(), 'Como máximo tres notas').toBeLessThanOrEqual(3);
  await expect(armarEquipos.porque, 'La explicación arranca plegada').not.toHaveAttribute('open');
}

test.describe('Armar equipos automáticamente', () => {
  test('genera un reparto equilibrado, deja retocarlo y no guarda hasta el final', async ({ homePage }) => {
    test.setTimeout(120_000);
    const admin: AdministracionPage = await homePage.gotoAdministracion();
    await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
    await homePage.page.waitForURL('**/administracion');
    await expect(admin.buttonDatePickerTrigger.or(admin.proximoPartidoHora), 'El panel de administración debe terminar de cargar').toBeVisible();

    const { partidoId } = await crearPartidoConConvocados(homePage.page, 14);
    const lados = await ladosDelPartido(homePage.page, partidoId);
    const [primero, segundo] = lados;

    try {
      await test.step('la misma semilla devuelve el mismo reparto', async () => {
        const primera = await homePage.page.request.get(`/api/partidos/${partidoId}/propuesta-equipos?semilla=0`);
        const segunda = await homePage.page.request.get(`/api/partidos/${partidoId}/propuesta-equipos?semilla=0`);
        expect(primera.ok(), 'La propuesta responde').toBeTruthy();
        expect(segunda.ok(), 'Repetir la semilla responde').toBeTruthy();
        const cuerpo1 = await primera.json();
        const cuerpo2 = await segunda.json();
        const ladoA = cuerpo1.data.equipos[0];
        const ladoB = cuerpo1.data.equipos[1];
        expect(ladoA.jugadores, 'La semilla 0 no cambia de un llamado a otro').toEqual(cuerpo2.data.equipos[0].jugadores);
        expect(ladoB.jugadores, 'El otro lado tampoco cambia').toEqual(cuerpo2.data.equipos[1].jugadores);
        expect(ladoA.id, 'El primer lado es el equipo de id más bajo').toBe(primero.id);
        expect(ladoB.id, 'El segundo lado es el otro equipo').toBe(segundo.id);
        expect(ladoA.nombre, 'El nombre sale del equipo, no de un color fijo').toBe(primero.nombre);
        expect(ladoA.color, 'El color sale del equipo').toBe(primero.color);
        expect(cuerpo1.data.indice, 'La primera propuesta es la 1').toBe(1);
        expect(cuerpo1.data.total, 'Hay al menos una propuesta').toBeGreaterThanOrEqual(1);
        expect(cuerpo1.data.total, 'No se ofrecen más de tres propuestas').toBeLessThanOrEqual(3);
        const fuera = await homePage.page.request.get(`/api/partidos/${partidoId}/propuesta-equipos?semilla=${cuerpo1.data.total}`);
        expect(fuera.status(), 'Pasado el total no hay otra propuesta').toBe(400);
        expect(ladoA.jugadores, 'Cada lado tiene 7 jugadores').toHaveLength(7);
        expect(ladoB.jugadores, 'El otro lado tiene 7 jugadores').toHaveLength(7);
        const idsA = new Set(ladoA.jugadores as number[]);
        const cruce = (ladoB.jugadores as number[]).filter((id) => idsA.has(id));
        expect(cruce, 'Ningún jugador está en los dos equipos').toHaveLength(0);
        const minimo = Math.min(...(ladoA.jugadores as number[]), ...(ladoB.jugadores as number[]));
        expect(ladoA.jugadores, 'El jugador de id más bajo va al primer equipo').toContain(minimo);
        expect(cuerpo1.data.notas.length, 'La API no devuelve más de tres notas').toBeLessThanOrEqual(3);
      });

      const armarEquipos = new ArmarEquiposPage(homePage.page);
      await armarEquipos.goto(partidoId);
      await armarEquipos.isReady();

      await test.step('generar rellena los dos equipos sin guardar', async () => {
        await expect(armarEquipos.buttonGenerar, 'Con 14 titulares se puede generar').toBeEnabled();
        await armarEquipos.buttonGenerar.click();
        await expect(armarEquipos.porque, 'La propuesta queda aplicada').toHaveAttribute('data-semilla', '0', { timeout: 45_000 });
        await assertRepartoEquilibrado(armarEquipos, 7, lados);
        await expect(armarEquipos.buttonConfirm, 'Guardar equipos queda habilitado').toBeEnabled();
      });

      await test.step('el contador avanza hasta la última propuesta y el botón se para', async () => {
        await expect(armarEquipos.contadorPropuesta, 'Se ve la primera propuesta').toHaveText(/Propuesta 1 de [123]/);
        await expect(armarEquipos.buttonAnterior, 'La primera no tiene anterior').toBeDisabled();
        await expect(armarEquipos.buttonAnterior, 'La flecha atrás se llama Propuesta anterior').toHaveAttribute('aria-label', 'Propuesta anterior');
        await expect(armarEquipos.buttonSiguiente, 'Sin otra vista, la flecha adelante está parada').toBeDisabled();
        await expect(armarEquipos.buttonSiguiente, 'La flecha adelante se llama Propuesta siguiente').toHaveAttribute('aria-label', 'Propuesta siguiente');
        const total = Number((await armarEquipos.contadorPropuesta.innerText()).match(/de (\d)/)?.[1]);
        expect(total, 'El total cabe en 1, 2 o 3').toBeGreaterThanOrEqual(1);
        expect(total, 'El total no pasa de 3').toBeLessThanOrEqual(3);

        if (total === 1) {
          await expect(armarEquipos.buttonOtra, 'Con un solo reparto no hay otra propuesta').toBeDisabled();
          await expect(armarEquipos.buttonOtra, 'El botón explica que no hay otra igual de equilibrada').toHaveText('No hay otra propuesta igual de equilibrada');
          return;
        }

        await expect(armarEquipos.buttonOtra, 'Todavía hay otra propuesta').toBeEnabled();
        const inicialPrimero = await armarEquipos.idsDe(primero.id);
        const inicialSegundo = await armarEquipos.idsDe(segundo.id);
        await armarEquipos.buttonOtra.click();
        await expect(armarEquipos.contadorPropuesta, 'Pasa a la segunda sin confirmación si no hubo retoque').toHaveText(`Propuesta 2 de ${total}`, { timeout: 45_000 });
        await expect(armarEquipos.buttonSiguiente, 'No hay una tercera ya vista').toBeDisabled();
        await expect(armarEquipos.buttonAnterior, 'Se puede volver a la primera').toBeEnabled();

        await armarEquipos.moverPrimero(primero.id, segundo.id);
        await armarEquipos.buttonAnterior.click();
        await expect(armarEquipos.dialogReemplazar, 'Un retoque a mano pide confirmación al volver').toBeVisible();
        await expect(armarEquipos.dialogReemplazar, 'El aviso es el de reemplazo').toContainText('Esto reemplaza los equipos actuales');
        await armarEquipos.buttonCancelarReemplazo.click();
        await expect(armarEquipos.countDe(primero.id), 'Cancelar conserva el retoque').toHaveText(`${primero.nombre} 6/8`);
        await armarEquipos.buttonAnterior.click();
        await armarEquipos.buttonReemplazar.click();
        await expect(armarEquipos.contadorPropuesta, 'La confirmación vuelve a la primera').toHaveText(`Propuesta 1 de ${total}`);
        expect(await armarEquipos.idsDe(primero.id), 'El primer equipo recupera el primer reparto').toEqual(inicialPrimero);
        expect(await armarEquipos.idsDe(segundo.id), 'El segundo equipo recupera el primer reparto').toEqual(inicialSegundo);

        await expect(armarEquipos.buttonSiguiente, 'La segunda ya vista se puede reabrir').toBeEnabled();
        await armarEquipos.buttonSiguiente.click();
        await expect(armarEquipos.contadorPropuesta, 'La flecha adelante reabre la segunda').toHaveText(`Propuesta 2 de ${total}`);

        let vistas = 2;
        while (vistas < total) {
          await expect(armarEquipos.buttonOtra, 'Otra propuesta genera la siguiente nueva').toBeEnabled();
          await armarEquipos.buttonOtra.click();
          vistas += 1;
          await expect(armarEquipos.contadorPropuesta, 'El contador avanza sin volver atrás').toHaveText(`Propuesta ${vistas} de ${total}`, { timeout: 45_000 });
        }

        await expect(armarEquipos.contadorPropuesta, 'Se queda en la última').toHaveText(`Propuesta ${total} de ${total}`);
        await expect(armarEquipos.buttonOtra, 'La última propuesta deshabilita el botón').toBeDisabled();
        await expect(armarEquipos.buttonOtra, 'El botón dice cuántas se han visto').toHaveText(`Ya has visto las ${total} propuestas`);
        await expect(armarEquipos.buttonSiguiente, 'En la última vista no hay una siguiente ya vista').toBeDisabled();
      });

      await test.step('mover un jugador recalcula el resumen y el pill', async () => {
        await armarEquipos.moverPrimero(primero.id, segundo.id);
        await expect(armarEquipos.countDe(primero.id), 'El primer equipo baja a 6/8').toHaveText(`${primero.nombre} 6/8`);
        await expect(armarEquipos.countDe(segundo.id), 'El segundo equipo sube a 8/8').toHaveText(`${segundo.nombre} 8/8`);
        const nivelPrimero = armarEquipos.seccionDe(primero.id).getByTestId('armar-equipos-nivel-medio');
        const nivelSegundo = armarEquipos.seccionDe(segundo.id).getByTestId('armar-equipos-nivel-medio');
        await expect(nivelPrimero, 'El nivel medio del primer equipo sigue en pantalla').toHaveText(/Nivel medio \d,\d/);
        await expect(nivelSegundo, 'El nivel medio del segundo equipo sigue en pantalla').toHaveText(/Nivel medio \d,\d/);
        const mediaPrimero = await mediaVisible(await nivelPrimero.innerText());
        const mediaSegundo = await mediaVisible(await nivelSegundo.innerText());
        const etiqueta = Math.abs(mediaPrimero - mediaSegundo) <= UMBRAL_MUY_PAREJOS
          ? ETIQUETA_MUY_PAREJOS
          : ETIQUETA_ALGO_DESIGUALES;
        await expect(armarEquipos.equilibrio, 'El pill se recalcula al mover').toHaveText(etiqueta);
      });

      await test.step('guardar y recargar conserva el retoque', async () => {
        await expect(armarEquipos.buttonConfirm, 'Se puede guardar con todos asignados').toBeEnabled();
        await armarEquipos.buttonConfirm.click();
        await expect(homePage.page.getByText('Equipos confirmados.'), 'Debe mostrarse el toast de confirmación').toBeVisible();
        await homePage.page.reload();
        await armarEquipos.isReady();
        await expect(armarEquipos.countDisponibles, 'Tras recargar no queda nadie sin asignar').toHaveText('Sin asignar 0');
        await expect(armarEquipos.countDe(primero.id), 'El primer equipo conserva el retoque').toHaveText(`${primero.nombre} 6/8`);
        await expect(armarEquipos.countDe(segundo.id), 'El segundo equipo conserva el retoque').toHaveText(`${segundo.nombre} 8/8`);
      });
    } finally {
      await borrarFila('partidos', partidoId);
    }
  });
});

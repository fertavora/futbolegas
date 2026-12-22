import { expect, test } from '@playwright/test';
import { altaJugadorDePrueba } from './helpers/altaJugador';
import { borrarFila, crearPartidoDePrueba, headersAdmin } from './helpers/partidoDePrueba';
import { JugadorDetallePage } from './pageobjects';

async function crearTemporadaPasada(nombre: string, inicio: string, fin: string): Promise<number> {
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/temporadas`, {
    method: 'POST',
    headers: await headersAdmin(),
    body: JSON.stringify({ nombre, fecha_inicio: inicio, fecha_fin: fin }),
  });
  const body = await res.text();
  expect(res.ok, `La temporada de prueba debe crearse (${res.status} ${body})`).toBeTruthy();
  const [fila] = JSON.parse(body) as { id: number }[];
  return fila.id;
}

async function marcarCampeon(jugadorId: number, temporadaId: number) {
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/campeones_historicos`, {
    method: 'POST',
    headers: await headersAdmin(),
    body: JSON.stringify({ jugador_id: jugadorId, temporada_id: temporadaId }),
  });
  const body = await res.text();
  expect(res.ok, `El título de prueba debe crearse (${res.status} ${body})`).toBeTruthy();
}

test.describe('Detalle de jugador', () => {
  test('un apuntado sin equipo no rompe la ficha ni el partido', async ({ page }) => {
    const nombre = `Sin Equipo ${Date.now()}`;
    // dorsal >= 10000: en QA la política de DELETE de jugadores solo cubre ese rango.
    const dorsal = 60000 + (Date.now() % 5000);
    let jugadorId: number | null = null;
    let partidoId: number | null = null;

    try {
      await test.step('el alta y un partido al inicio de temporada dejan un apuntado sin lado', async () => {
        const createRes = await altaJugadorDePrueba(page, nombre, dorsal);
        const createBody = await createRes.text();
        expect(createRes.ok(), `El alta del jugador de prueba debe responder OK (${createRes.status()} ${createBody})`).toBeTruthy();
        const listRes = await page.request.get('/api/jugadores');
        expect(listRes.ok(), 'El listado de jugadores debe responder OK').toBeTruthy();
        const list = await listRes.json();
        const creado = list.data.find((jugador: { nombre: string; id: number }) => jugador.nombre === nombre);
        expect(creado, 'El jugador recién creado debe aparecer en el listado').toBeTruthy();
        jugadorId = creado.id;
        expect(creado.nombre, 'El listado debe devolver el nombre enviado').toBe(nombre);

        const conLado = (list.data as { id: number }[]).filter((jugador) => jugador.id !== jugadorId).slice(0, 2);
        expect(conLado.length, 'Hacen falta dos jugadores ya existentes para los dos lados').toBe(2);

        const partido = await crearPartidoDePrueba(page);
        partidoId = partido.id;
        const alineacionRes = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/alineaciones`, {
          method: 'POST',
          headers: await headersAdmin(),
          body: JSON.stringify([
            { partido_id: partidoId, jugador_id: jugadorId, equipo_id: null, puntos: 0 },
            { partido_id: partidoId, jugador_id: conLado[0].id, equipo_id: partido.equipo1Id, puntos: 0 },
            { partido_id: partidoId, jugador_id: conLado[1].id, equipo_id: partido.equipo2Id, puntos: 0 },
          ]),
        });
        const alineacionBody = await alineacionRes.text();
        expect(alineacionRes.ok, `Las alineaciones de prueba deben crearse (${alineacionRes.status} ${alineacionBody})`).toBeTruthy();
      });

      await test.step('la ficha muestra el nombre de la API y Sin equipo', async () => {
        const detalle = new JugadorDetallePage(page);
        await detalle.goto(jugadorId!);
        await detalle.isReady();
        await expect(detalle.nombre, 'La ficha debe mostrar el nombre devuelto por la API').toHaveText(nombre);
        await expect(detalle.equipo, 'La inscripción sin lado debe decir Sin equipo').toHaveText('Sin equipo');
        await expect(detalle.estrellas, 'Un jugador sin títulos no lleva estrellas').toHaveCount(0);
        await expect(detalle.titulos, 'Un jugador sin títulos no lleva pills').toHaveCount(0);
      });

      await test.step('el partido sigue mostrando el campo aunque haya un apuntado sin lado', async () => {
        await page.goto(`/partidoDetalle/${partidoId}`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByTestId('partido-detalle'), 'La página del partido debe montarse').toBeVisible();
        await expect(page.getByTestId('campo'), 'El campo debe verse con los dos lados asignados').toBeVisible();
      });
    } finally {
      if (partidoId != null) await borrarFila('partidos', partidoId);
      if (jugadorId != null) await borrarFila('jugadores', jugadorId);
    }
  });

  test('muestra los títulos de campeón y los resume a partir de tres', async ({ page }) => {
    const sello = Date.now();
    const nombre = `Titulos ${sello}`;
    const dorsal = 70000 + (sello % 2000);
    const nombreReciente = `Temp ${sello} reciente`;
    const nombreMedia = `Temp ${sello} media`;
    const nombreAntigua = `Temp ${sello} antigua`;
    let jugadorId: number | null = null;
    const temporadas: number[] = [];

    try {
      await test.step('dos temporadas pasadas sin partidos, creadas por el test, dejan dos títulos', async () => {
        const createRes = await altaJugadorDePrueba(page, nombre, dorsal);
        const createBody = await createRes.text();
        expect(createRes.ok(), `El alta del jugador de prueba debe responder OK (${createRes.status()} ${createBody})`).toBeTruthy();
        const listRes = await page.request.get('/api/jugadores');
        expect(listRes.ok(), 'El listado de jugadores debe responder OK').toBeTruthy();
        const list = await listRes.json();
        const creado = list.data.find((jugador: { nombre: string; id: number }) => jugador.nombre === nombre);
        expect(creado, 'El jugador recién creado debe aparecer en el listado').toBeTruthy();
        jugadorId = creado.id;

        const idReciente = await crearTemporadaPasada(nombreReciente, '2020-09-01', '2021-06-30');
        const idMedia = await crearTemporadaPasada(nombreMedia, '2019-09-01', '2020-06-30');
        temporadas.push(idReciente, idMedia);
        await marcarCampeon(jugadorId!, idMedia);
        await marcarCampeon(jugadorId!, idReciente);

        const ficha = await page.request.get(`/api/jugadores/${jugadorId}`);
        expect(ficha.ok(), 'La ficha debe responder OK').toBeTruthy();
        const nombres = ((await ficha.json()).data[0].titulos as { nombre: string }[]).map((titulo) => titulo.nombre);
        expect(nombres, 'Los títulos van de la temporada más reciente a la más antigua').toEqual([nombreReciente, nombreMedia]);

        const lista = await page.request.get('/api/temporadas');
        expect(lista.ok(), 'El listado de temporadas debe responder OK').toBeTruthy();
        const ids = new Set(((await lista.json()).data as { id: number }[]).map((temporada) => temporada.id));
        expect(ids.has(idReciente), 'Una temporada sin partidos no entra en el selector').toBe(false);
        expect(ids.has(idMedia), 'La otra temporada sin partidos tampoco entra en el selector').toBe(false);
        expect(ids.size, 'Siguen saliendo las temporadas que sí tienen partidos').toBeGreaterThan(0);
      });

      await test.step('la ficha pinta una pill por temporada y una estrella por título', async () => {
        const detalle = new JugadorDetallePage(page);
        await detalle.goto(jugadorId!);
        await detalle.isReady();
        await expect(detalle.estrellas, 'Hay una estrella por título').toHaveCount(2);
        await expect(detalle.estrellas.first(), 'La estrella se ve encima del avatar').toBeVisible();
        await expect(detalle.filaEstrellas, 'El grupo anuncia cuántos títulos hay').toHaveAttribute('aria-label', '2 títulos de campeón');
        await expect(detalle.cuentaEstrellas, 'Con cinco títulos o menos no aparece la cuenta').toHaveCount(0);
        await expect(detalle.titulos, 'Hay una pill por temporada').toHaveCount(2);
        await expect(detalle.titulos.first(), 'La pill de la temporada reciente se ve').toBeVisible();
        await expect(detalle.titulos.nth(0), 'La primera pill es la temporada más reciente').toHaveAttribute('aria-label', `Campeón ${nombreReciente}`);
        await expect(detalle.titulos.nth(1), 'La segunda pill es la temporada anterior').toHaveAttribute('aria-label', `Campeón ${nombreMedia}`);
      });

      await test.step('al llegar a tres títulos queda una sola pill con las temporadas en el aria-label', async () => {
        const idAntigua = await crearTemporadaPasada(nombreAntigua, '2018-09-01', '2019-06-30');
        temporadas.push(idAntigua);
        await marcarCampeon(jugadorId!, idAntigua);

        const detalle = new JugadorDetallePage(page);
        await detalle.goto(jugadorId!);
        await detalle.isReady();
        await expect(detalle.estrellas, 'Con tres títulos sigue habiendo una estrella por título').toHaveCount(3);
        await expect(detalle.filaEstrellas, 'El grupo cuenta los tres títulos').toHaveAttribute('aria-label', '3 títulos de campeón');
        await expect(detalle.cuentaEstrellas, 'La cuenta ×N de las estrellas espera a más de cinco').toHaveCount(0);
        await expect(detalle.titulos, 'Tres títulos se resumen en una pill').toHaveCount(1);
        await expect(detalle.titulos, 'El texto visible cuenta los títulos').toHaveText('Campeón ×3');
        await expect(
          detalle.titulos,
          'El aria-label lista las temporadas de la más reciente a la más antigua',
        ).toHaveAttribute('aria-label', `Campeón ${nombreReciente}, ${nombreMedia}, ${nombreAntigua}`);
      });
    } finally {
      for (const temporadaId of temporadas) await borrarFila('temporadas', temporadaId);
      if (jugadorId != null) await borrarFila('jugadores', jugadorId);
    }
  });
});

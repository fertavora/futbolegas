import { expect, test, type Page } from '@playwright/test';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { borrarFila, equiposYTemporadaActual, fechaPasadaEnTemporada, headersAdmin } from './helpers/partidoDePrueba';
import { aplicarSesion } from './helpers/sesionNavegador';
import { rutaGrupo } from './helpers/grupoPrueba';
import { PartidoDetallePage, ProximoPartidoPage } from './pageobjects';

type PartidoFila = {
  id: number;
  fecha: string;
  equipo1_goles: number | null;
  equipo2_goles: number | null;
};

type PartidoDePrueba = {
  id: number;
  fecha: string;
  equipo1Id: number;
  equipo2Id: number;
};

function sinResultado(partido: Pick<PartidoFila, 'equipo1_goles' | 'equipo2_goles'>): boolean {
  return partido.equipo1_goles == null || partido.equipo2_goles == null;
}

function partes(iso: string): [number, number, number, number, number, number] {
  const completo = iso.includes('T') ? iso : `${iso}T00:00:00`;
  const [dia, hora] = completo.split('T');
  const [anio, mes, diaNum] = dia.split('-').map(Number);
  const [hh, mm, ss] = hora.split(':').map(Number);
  return [anio, mes, diaNum, hh || 0, mm || 0, ss || 0];
}

function desdeUtc(anio: number, mes: number, dia: number, hh: number, mm: number, ss: number): string {
  const fecha = new Date(Date.UTC(anio, mes - 1, dia, hh, mm, ss));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${fecha.getUTCFullYear()}-${pad(fecha.getUTCMonth() + 1)}-${pad(fecha.getUTCDate())}T${pad(fecha.getUTCHours())}:${pad(fecha.getUTCMinutes())}:${pad(fecha.getUTCSeconds())}`;
}

function sumarSegundos(iso: string, segundos: number): string {
  const [anio, mes, dia, hh, mm, ss] = partes(iso);
  return desdeUtc(anio, mes, dia, hh, mm, ss + segundos);
}

function fechaAntesDe(ahora: string, cota: string | null): string {
  if (!cota) return sumarSegundos(ahora, 30 * 60);
  const conMargen = sumarSegundos(ahora, 30 * 60);
  if (conMargen < cota) return conMargen;
  const corto = sumarSegundos(ahora, 60);
  if (corto < cota) return corto;
  const unSegundo = sumarSegundos(ahora, 1);
  if (unSegundo < cota) return unSegundo;
  throw new Error('No hay hueco entre ahora y el próximo partido sin resultado');
}

async function asegurarSesionAdmin(page: Page) {
  const email = process.env.TEST_USER_EMAIL;
  const password = process.env.TEST_USER_PASSWORD;
  if (!email || !password) {
    throw new Error('Faltan TEST_USER_EMAIL o TEST_USER_PASSWORD');
  }
  await aplicarSesion(page, email, password);
}

async function listar(page: Page, filtro?: 'next'): Promise<PartidoFila[]> {
  await asegurarSesionAdmin(page);
  const ruta = filtro ? '/api/partidos?filter=next' : '/api/partidos';
  const respuesta = await page.request.get(ruta);
  expect(respuesta.ok(), `El listado de partidos responde (${respuesta.status()})`).toBeTruthy();
  const cuerpo = await respuesta.json() as { data?: PartidoFila[] };
  return cuerpo.data ?? [];
}

async function crearPartido(
  page: Page,
  fecha: string,
  goles: { equipo1: number; equipo2: number } | null,
): Promise<PartidoDePrueba> {
  const { equipo1Id, equipo2Id, temporada } = await equiposYTemporadaActual(page);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  let ultimo = '';
  for (let intento = 0; intento < 12; intento += 1) {
    const candidata = intento === 0 ? fecha : sumarSegundos(fecha, intento);
    const respuesta = await fetch(`${url}/rest/v1/partidos`, {
      method: 'POST',
      headers: await headersAdmin(),
      body: JSON.stringify({
        fecha: candidata,
        temporada_id: temporada.id,
        grupo_id: temporada.grupo_id,
        equipo1_id: equipo1Id,
        equipo2_id: equipo2Id,
        equipo1_goles: goles?.equipo1 ?? null,
        equipo2_goles: goles?.equipo2 ?? null,
      }),
    });
    const body = await respuesta.text();
    if (respuesta.status === 409 || body.includes('23505')) {
      ultimo = body;
      continue;
    }
    expect(respuesta.ok, `El partido de prueba debe crearse (${respuesta.status} ${body.slice(0, 180)})`).toBeTruthy();
    const [partido] = JSON.parse(body) as { id: number }[];
    return { id: partido.id, fecha: candidata, equipo1Id, equipo2Id };
  }
  throw new Error(`No hubo una hora libre para el partido (${ultimo.slice(0, 180)})`);
}

async function dosJugadores(page: Page): Promise<[number, number]> {
  const respuesta = await page.request.get('/api/jugadores');
  expect(respuesta.ok(), 'La lista de jugadores responde').toBeTruthy();
  const cuerpo = await respuesta.json() as { data?: { id: number }[] };
  const ids = (cuerpo.data ?? [])
    .map((jugador) => jugador.id)
    .filter((id) => Number.isInteger(id))
    .sort((a, b) => a - b);
  expect(ids.length, 'Hacen falta dos jugadores para armar los dos lados').toBeGreaterThanOrEqual(2);
  return [ids[0], ids[1]];
}

async function armarDosLados(partido: PartidoDePrueba, jugadores: [number, number]) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const respuesta = await fetch(`${url}/rest/v1/alineaciones`, {
    method: 'POST',
    headers: await headersAdmin(),
    body: JSON.stringify([
      { partido_id: partido.id, jugador_id: jugadores[0], equipo_id: partido.equipo1Id, estado: 'titular' },
      { partido_id: partido.id, jugador_id: jugadores[1], equipo_id: partido.equipo2Id, estado: 'titular' },
    ]),
  });
  const body = await respuesta.text();
  expect(respuesta.ok, `Las alineaciones de prueba deben crearse (${respuesta.status} ${body.slice(0, 180)})`).toBeTruthy();
}

test('con resultado la ficha muestra el campo y no la inscripción', async ({ page }) => {
  const { temporada } = await equiposYTemporadaActual(page);
  const partido = await crearPartido(page, fechaPasadaEnTemporada(temporada), { equipo1: 2, equipo2: 7 });

  try {
    await armarDosLados(partido, await dosJugadores(page));
    const detalle = new PartidoDetallePage(page);

    await test.step('el marcador y el campo quedan a la vista', async () => {
      await detalle.goto(partido.id);
      await detalle.isReady();
      await expect(detalle.page.getByTestId('partido-detalle'), 'La ficha sabe que el partido ya tiene resultado').toHaveAttribute('data-jugado', 'true');
      await expect(detalle.marcador, 'La cabecera del marcador está arriba').toBeVisible();
      await expect(detalle.goles1, 'Se ven los goles que acaba de guardar el test').toHaveText('2');
      await expect(detalle.goles2, 'Se ven los goles del otro lado').toHaveText('7');
      await expect(detalle.campo, 'El campo de juego está justo debajo').toBeVisible();
    });

    await test.step('no queda nada del bloque de inscripción', async () => {
      await expect(detalle.inscripcion, 'No se renderiza la inscripción').toHaveCount(0);
      await expect(detalle.encabezado, 'No se repite el encabezado de próximo partido').toHaveCount(0);
      await expect(detalle.etiqueta, 'No aparece la píldora de inscripción').toHaveCount(0);
      await expect(detalle.barra, 'No aparece la barra de cupo').toHaveCount(0);
      await expect(detalle.resumenTitulares, 'No aparece el resumen de titulares').toHaveCount(0);
      await expect(detalle.listas, 'No aparecen las listas de titulares, suplentes y bajas').toHaveCount(0);
    });
  } finally {
    await borrarFila('partidos', partido.id);
  }
});

test('sin resultado y con equipos la ficha muestra el campo y no la inscripción', async ({ page }) => {
  const { temporada } = await equiposYTemporadaActual(page);
  const partido = await crearPartido(page, fechaPasadaEnTemporada(temporada), null);

  try {
    await armarDosLados(partido, await dosJugadores(page));
    const detalle = new PartidoDetallePage(page);
    await detalle.goto(partido.id);
    await detalle.isReady();

    await test.step('el marcador y el campo quedan, sin la convocatoria', async () => {
      await expect(detalle.page.getByTestId('partido-detalle'), 'La ficha no lo da por jugado').toHaveAttribute('data-jugado', 'false');
      await expect(detalle.marcador, 'El marcador sigue arriba').toBeVisible();
      await expect(detalle.campo, 'El campo sigue disponible si los equipos ya están armados').toBeVisible();
      await expect(detalle.jugadoresCampo, 'El campo muestra los dos jugadores que apuntó el test').toHaveCount(2);
      await expect(detalle.inscripcion, 'Con equipos armados no se muestra la inscripción').toHaveCount(0);
      await expect(detalle.encabezado, 'No se repite el encabezado de la convocatoria').toHaveCount(0);
      await expect(detalle.etiqueta, 'No aparece la píldora de inscripción').toHaveCount(0);
      await expect(detalle.barra, 'No aparece la barra de cupo').toHaveCount(0);
      await expect(detalle.resumenTitulares, 'No aparece el resumen de titulares').toHaveCount(0);
      await expect(detalle.listas, 'No aparecen las listas de titulares, suplentes y bajas').toHaveCount(0);
    });
  } finally {
    await borrarFila('partidos', partido.id);
  }
});

test('sin equipos ni resultado la ficha muestra la inscripción y no el campo', async ({ page }) => {
  const { temporada } = await equiposYTemporadaActual(page);
  const partido = await crearPartido(page, fechaPasadaEnTemporada(temporada), null);

  try {
    const detalle = new PartidoDetallePage(page);
    await detalle.goto(partido.id);
    await detalle.inscripcion.waitFor();

    await test.step('la convocatoria ocupa el sitio del campo', async () => {
      await expect(detalle.page.getByTestId('partido-detalle'), 'La ficha no lo da por jugado').toHaveAttribute('data-jugado', 'false');
      await expect(detalle.marcador, 'El marcador sigue arriba').toBeVisible();
      await expect(detalle.inscripcion, 'Sin equipos se muestra la inscripción').toBeVisible();
      await expect(detalle.campo, 'Sin equipos no hay campo').toHaveCount(0);
    });
  } finally {
    await borrarFila('partidos', partido.id);
  }
});

test('Inicio deja de mostrar como próximo un partido con resultado', async ({ page }) => {
  const ahora = nowInLeagueTimezone();
  const anteriores = await listar(page);
  const cota = anteriores
    .filter((partido) => partido.fecha > ahora && sinResultado(partido))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))[0]?.fecha ?? null;
  const conResultado = await crearPartido(page, fechaAntesDe(ahora, cota), { equipo1: 1, equipo2: 0 });
  let sinId = 0;

  try {
    const tarjeta = page.getByTestId('proximoPartidoDiv');
    const vacioTexto = page.getByTestId('proximoPartidoVacioTexto');
    const esperado = (await listar(page))
      .filter((partido) => partido.fecha > nowInLeagueTimezone() && partido.id !== conResultado.id && sinResultado(partido))
      .sort((a, b) => a.fecha.localeCompare(b.fecha))[0];

    await test.step('el partido con resultado no ocupa la tarjeta', async () => {
      await page.goto(rutaGrupo('/'));
      await expect(page.getByTestId('proximoPartidoVacio').or(tarjeta), 'La zona del próximo partido termina de cargar').toBeVisible();
      if (!esperado) {
        await expect(vacioTexto, 'Sin otro partido futuro queda el estado vacío').toHaveText('Todavía no hay partido programado');
        await expect(tarjeta, 'La tarjeta no enlaza al partido que ya tiene resultado').toHaveCount(0);
      } else {
        await expect(tarjeta, 'La tarjeta sigue en el próximo partido que no tiene resultado').toHaveAttribute('data-partido-id', String(esperado.id));
      }
    });

    if (!esperado) {
      const sinResultadoPartido = await test.step('el siguiente sin resultado pasa a ser el próximo', async () => {
        const creado = await crearPartido(page, sumarSegundos(conResultado.fecha, 60 * 60), null);
        sinId = creado.id;
        await page.goto(rutaGrupo('/'));
        await expect(tarjeta, 'Inicio muestra el partido que todavía no tiene resultado').toHaveAttribute('data-partido-id', String(creado.id));
        return creado;
      });

      await test.step('si ese partido desaparece, vuelve el vacío', async () => {
        await borrarFila('partidos', sinResultadoPartido.id);
        sinId = 0;
        await page.goto(rutaGrupo('/'));
        await expect(vacioTexto, 'Otra vez no hay partido programado').toHaveText('Todavía no hay partido programado');
        await expect(tarjeta, 'No reaparece el partido que ya tiene resultado').toHaveCount(0);
      });
    }
  } finally {
    if (sinId) await borrarFila('partidos', sinId);
    await borrarFila('partidos', conResultado.id);
  }
});

test('/proximoPartido salta al siguiente sin resultado o muestra el vacío', { tag: '@smoke' }, async ({ page }) => {
  const ahora = nowInLeagueTimezone();
  const anteriores = await listar(page);
  const masTarde = anteriores.map((partido) => partido.fecha).sort().at(-1);
  const base = masTarde && masTarde > ahora ? masTarde : ahora;
  const conResultado = await crearPartido(page, sumarSegundos(base, 60 * 60), { equipo1: 4, equipo2: 2 });
  let sinId = 0;
  let lejanoId = 0;

  try {
    const pagina = new ProximoPartidoPage(page);

    await test.step('un partido con resultado no es el próximo', async () => {
      const proximos = await listar(page, 'next');
      expect(proximos.some((partido) => partido.id === conResultado.id), 'filter=next excluye el partido con resultado').toBe(false);
      await pagina.goto();
      await expect(pagina.vacio.or(pagina.ficha), 'La ruta termina de cargar').toBeVisible();
      if (proximos.length === 0) {
        await expect(pagina.vacioTexto, 'Sin otro partido se reutiliza el vacío de Inicio').toHaveText('Todavía no hay partido programado');
        await expect(pagina.ficha, 'No hay ficha de inscripción').toHaveCount(0);
        await expect(pagina.listas, 'No hay listas de inscripción').toHaveCount(0);
      } else {
        await expect(pagina.ficha, 'La ficha es el siguiente partido sin resultado').toHaveAttribute('data-partido-id', String(proximos[0].id));
        expect(proximos[0].id, 'Ese partido no es el que ya tiene resultado').not.toBe(conResultado.id);
      }
    });

    const sinResultadoPartido = await test.step('el siguiente sin resultado es el más cercano, no el más lejano', async () => {
      const futuros = (await listar(page)).filter((partido) => partido.fecha > ahora && partido.id !== conResultado.id);
      const cota = futuros.map((partido) => partido.fecha).sort()[0] ?? null;
      const cercano = await crearPartido(page, fechaAntesDe(ahora, cota), null);
      sinId = cercano.id;
      const lejano = await crearPartido(page, sumarSegundos(cercano.fecha, 10 * 24 * 60 * 60), null);
      lejanoId = lejano.id;
      const proximos = await listar(page, 'next');
      expect(proximos[0]?.id, 'filter=next devuelve el partido futuro más cercano').toBe(cercano.id);
      expect(proximos.some((partido) => partido.id === lejano.id), 'El más lejano no encabeza el listado').toBe(false);
      await pagina.goto();
      await expect(pagina.ficha, 'La ruta muestra el partido más cercano').toHaveAttribute('data-partido-id', String(cercano.id));
      await expect(pagina.listas, 'Sin equipos guardados se ven las listas de inscripción').toBeVisible();
      await expect(pagina.resumenTitulares, 'El cupo de titulares sigue en la ficha').toBeVisible();
      await expect(pagina.vacio, 'Ya no es el estado vacío').toHaveCount(0);
      return cercano;
    });

    await test.step('al quitarlo no vuelve el partido que ya tiene resultado', async () => {
      await borrarFila('partidos', sinResultadoPartido.id);
      sinId = 0;
      const proximos = await listar(page, 'next');
      expect(proximos.some((partido) => partido.id === conResultado.id), 'El partido con resultado sigue fuera').toBe(false);
      await pagina.goto();
      await expect(pagina.vacio.or(pagina.ficha), 'La ruta vuelve a cargar').toBeVisible();
      if (proximos.length === 0) {
        await expect(pagina.vacioTexto, 'Sin candidatos queda el vacío').toHaveText('Todavía no hay partido programado');
        await expect(pagina.ficha, 'No se muestra la ficha del partido jugado').toHaveCount(0);
      } else {
        await expect(pagina.ficha, 'Se muestra el siguiente que sigue sin resultado').toHaveAttribute('data-partido-id', String(proximos[0].id));
      }
    });
  } finally {
    if (sinId) await borrarFila('partidos', sinId);
    if (lejanoId) await borrarFila('partidos', lejanoId);
    await borrarFila('partidos', conResultado.id);
  }
});

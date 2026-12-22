import { expect, test, type Page } from '@playwright/test';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { CUPO_TITULARES } from '@/lib/inscripcionPartido';
import { adminRest } from './helpers/adminRest';
import { borrarFila, crearPartidoDePrueba, equiposYTemporadaActual, headersAdmin } from './helpers/partidoDePrueba';
import { AdministracionPage, ProximoPartidoPage } from './pageobjects';

type JugadorCreado = { id: number; nombre: string };
type Alta = {
  ok?: boolean;
  estado?: string;
  orden_llegada?: number | null;
  code?: string;
  error?: { code?: string };
  notificacion?: unknown;
};

function credencialesAdmin() {
  return {
    email: process.env.TEST_USER_EMAIL || 'admin@litoralbeach.com',
    password: process.env.TEST_USER_PASSWORD || 'password123',
  };
}

async function entrarAdmin(page: Page) {
  const { email, password } = credencialesAdmin();
  const pantalla = new AdministracionPage(page);
  await pantalla.goto();
  await pantalla.login(email, password);
  await page.waitForURL('**/administracion');
}

async function crearJugadores(nombres: string[]): Promise<JugadorCreado[]> {
  const base = 40000 + (Date.now() % 20000);
  const response = await adminRest('/rest/v1/jugadores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(nombres.map((nombre, indice) => ({
      nombre,
      dorsal: base + indice,
    }))),
  });
  expect(response.ok, `Los jugadores de prueba deben crearse (${response.status})`).toBeTruthy();
  return await response.json() as JugadorCreado[];
}

async function borrarJugadores(ids: number[]) {
  for (const id of ids) {
    await borrarFila('jugadores', id);
  }
}

async function apuntar(partidoId: number, jugadorIds: number[], estado: 'titular' | 'suplente' | 'baja') {
  const response = await adminRest('/rest/v1/alineaciones', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(jugadorIds.map((jugadorId) => ({
      partido_id: partidoId,
      jugador_id: jugadorId,
      estado,
    }))),
  });
  expect(response.ok, `La convocatoria de prueba debe crearse (${response.status})`).toBeTruthy();
}

async function leerAlta(partidoId: number, jugadorId: number) {
  const response = await adminRest(
    `/rest/v1/alineaciones?select=estado,orden_llegada,baja_titular_en&partido_id=eq.${partidoId}&jugador_id=eq.${jugadorId}`,
  );
  expect(response.ok, 'La alineación creada se puede leer').toBeTruthy();
  const filas = await response.json() as { estado: string; orden_llegada: number | null; baja_titular_en: string | null }[];
  expect(filas, 'Hay una sola fila para ese jugador').toHaveLength(1);
  return filas[0];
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

async function crearProximo(page: Page): Promise<number> {
  const ahora = nowInLeagueTimezone();
  const listado = await page.request.get('/api/partidos');
  expect(listado.ok(), 'El listado de partidos responde').toBeTruthy();
  const partidos = ((await listado.json()).data ?? []) as { fecha: string; equipo1_goles: number | null; equipo2_goles: number | null }[];
  const futuros = partidos
    .filter((partido) => partido.fecha > ahora && (partido.equipo1_goles == null || partido.equipo2_goles == null))
    .map((partido) => partido.fecha)
    .sort();
  const fecha = fechaAntesDe(ahora, futuros[0] ?? null);
  const { equipo1Id, equipo2Id, temporada } = await equiposYTemporadaActual(page);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  let ultimo = '';
  for (let intento = 0; intento < 12; intento += 1) {
    const candidata = intento === 0 ? fecha : sumarSegundos(fecha, intento);
    if (futuros[0] && candidata >= futuros[0]) break;
    const respuesta = await fetch(`${url}/rest/v1/partidos`, {
      method: 'POST',
      headers: await headersAdmin(),
      body: JSON.stringify({
        fecha: candidata,
        temporada_id: temporada.id,
        equipo1_id: equipo1Id,
        equipo2_id: equipo2Id,
        equipo1_goles: null,
        equipo2_goles: null,
      }),
    });
    const body = await respuesta.text();
    if (respuesta.status === 409 || body.includes('23505')) {
      ultimo = body;
      continue;
    }
    expect(respuesta.ok, `El próximo partido de prueba debe crearse (${respuesta.status})`).toBeTruthy();
    const [partido] = JSON.parse(body) as { id: number }[];
    return partido.id;
  }
  throw new Error(`No hubo una hora libre para el próximo partido (${ultimo.slice(0, 180)})`);
}

function fila(page: Page, lista: string, jugadorId: number) {
  return page.locator(`[data-testid="${lista}"] [data-testid="fila-inscripcion"][data-jugador-id="${jugadorId}"]`);
}

test('el API acepta titular, suplente o baja y corta el cupo en 16', async ({ page }) => {
  const token = Date.now().toString(36);
  const partido = await crearPartidoDePrueba(page);
  const nombres = [
    `Alta ${token} plain`,
    `Alta ${token} vacio`,
    `Alta ${token} suplente-a`,
    `Alta ${token} suplente-b`,
    `Alta ${token} suplente-c`,
    `Alta ${token} baja`,
    ...Array.from({ length: CUPO_TITULARES + 2 }, (_, indice) => `Alta ${token} cupo-${indice}`),
  ];
  const jugadores = await crearJugadores(nombres);
  const [plain, vacio, suplenteA, suplenteB, suplenteC, baja, ...cupo] = jugadores;
  const ruta = (jugadorId: number) => `/api/partidos/${partido.id}/alineaciones/${jugadorId}`;

  try {
    await entrarAdmin(page);

    await test.step('sin estado el alta sigue siendo titular y no avisa', async () => {
      const sinBody = await page.request.post(ruta(plain.id));
      expect(sinBody.status(), 'Un POST sin body responde 201').toBe(201);
      const sinJson = await sinBody.json() as Alta;
      expect(sinJson.estado, 'El estado por defecto es titular').toBe('titular');
      expect(sinJson.orden_llegada, 'El titular no lleva orden de llegada').toBeNull();
      expect(sinJson.notificacion, 'Añadir como titular no notifica').toBeUndefined();
      const filaPlain = await leerAlta(partido.id, plain.id);
      expect(filaPlain.estado, 'La fila queda titular').toBe('titular');
      expect(filaPlain.orden_llegada, 'La fila titular no tiene orden').toBeNull();
      expect(filaPlain.baja_titular_en, 'El alta no marca una baja de titular').toBeNull();

      const vacioRes = await page.request.post(ruta(vacio.id), { data: {} });
      expect(vacioRes.status(), 'Un body sin estado responde 201').toBe(201);
      expect((await vacioRes.json() as Alta).estado, 'Sin estado también es titular').toBe('titular');
    });

    await test.step('un estado que no es de la convocatoria responde 400', async () => {
      const invalido = await page.request.post(ruta(baja.id), { data: { estado: 'capitan' } });
      expect(invalido.status(), 'El estado desconocido responde 400').toBe(400);
      expect((await invalido.json() as Alta).code, 'El código es estado inválido').toBe('estado_invalido');
      const lectura = await adminRest(
        `/rest/v1/alineaciones?select=id&partido_id=eq.${partido.id}&jugador_id=eq.${baja.id}`,
      );
      expect(await lectura.json(), 'El estado inválido no inserta fila').toEqual([]);
    });

    await test.step('suplente guarda orden, baja no, y repetir al jugador es duplicado', async () => {
      const altaA = await page.request.post(ruta(suplenteA.id), { data: { estado: 'suplente' } });
      const altaB = await page.request.post(ruta(suplenteB.id), { data: { estado: 'suplente' } });
      expect(altaA.status(), 'El suplente se añade').toBe(201);
      expect(altaB.status(), 'El segundo suplente se añade').toBe(201);
      const jsonA = await altaA.json() as Alta;
      const jsonB = await altaB.json() as Alta;
      expect(jsonA.notificacion, 'Añadir como suplente no notifica').toBeUndefined();
      expect(jsonB.orden_llegada, 'El segundo suplente llega después').toBeGreaterThan(jsonA.orden_llegada ?? 0);
      const filaA = await leerAlta(partido.id, suplenteA.id);
      expect(filaA.orden_llegada, 'El orden queda guardado').toBe(jsonA.orden_llegada);

      const repetido = await page.request.post(ruta(plain.id), { data: { estado: 'suplente' } });
      expect(repetido.status(), 'El jugador ya convocado no se duplica').toBe(500);
      expect((await repetido.json() as Alta).error?.code, 'El código es el de la clave única').toBe('23505');

      const borrado = await adminRest(
        `/rest/v1/alineaciones?partido_id=eq.${partido.id}&jugador_id=eq.${suplenteB.id}`,
        { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
      );
      expect(borrado.ok, 'Se puede quitar el suplente intermedio').toBeTruthy();
      const altaC = await page.request.post(ruta(suplenteC.id), { data: { estado: 'suplente' } });
      expect(altaC.status(), 'Otro suplente se añade tras el hueco').toBe(201);
      const jsonC = await altaC.json() as Alta;
      expect(jsonC.orden_llegada, 'El orden no reutiliza el del suplente borrado').toBeGreaterThan(jsonB.orden_llegada ?? 0);

      const altaBaja = await page.request.post(ruta(baja.id), { data: { estado: 'baja' } });
      expect(altaBaja.status(), 'La baja directa se añade').toBe(201);
      const jsonBaja = await altaBaja.json() as Alta;
      expect(jsonBaja.estado, 'El estado es baja').toBe('baja');
      expect(jsonBaja.orden_llegada, 'La baja no lleva orden de llegada').toBeNull();
      expect(jsonBaja.notificacion, 'Añadir como baja no notifica').toBeUndefined();
      const filaBaja = await leerAlta(partido.id, baja.id);
      expect(filaBaja.estado, 'La fila queda en baja').toBe('baja');
      expect(filaBaja.orden_llegada, 'La fila de baja no tiene orden').toBeNull();
      expect(filaBaja.baja_titular_en, 'Una baja directa no libera plaza ni abre el aviso').toBeNull();
    });

    await test.step('con 16 titulares no entra otro y dos altas a la vez no se pasan', async () => {
      // plain y vacío ya ocupan dos plazas de titular.
      const titularesPrevios = 2;
      const faltanParaQuince = CUPO_TITULARES - 1 - titularesPrevios;
      const plazas = cupo.slice(0, faltanParaQuince);
      const [primero, segundo] = cupo.slice(faltanParaQuince);
      expect(primero && segundo, 'Hay dos jugadores para la carrera del cupo').toBeTruthy();
      await apuntar(partido.id, plazas.map((jugador) => jugador.id), 'titular');
      const [una, otra] = await Promise.all([
        page.request.post(ruta(primero.id), { data: { estado: 'titular' } }),
        page.request.post(ruta(segundo.id), { data: { estado: 'titular' } }),
      ]);
      const estados = [una.status(), otra.status()].sort((a, b) => a - b);
      expect(estados, 'Una alta entra y la otra choca con el cupo').toEqual([201, 409]);
      const perdedor = una.status() === 409 ? una : otra;
      expect((await perdedor.json() as Alta).code, 'El conflicto es el cupo de titulares').toBe('cupo_titulares');
      const lectura = await page.request.get(`/api/partidos/${partido.id}/alineaciones`);
      expect(lectura.ok(), 'La convocatoria se puede leer').toBeTruthy();
      const cuerpo = await lectura.json() as { data: { alineaciones: { estado?: string | null }[] } };
      const titulares = cuerpo.data.alineaciones.filter((filaAlta) => (filaAlta.estado ?? 'titular') === 'titular');
      expect(titulares, 'No hay más de 16 titulares').toHaveLength(CUPO_TITULARES);

      const sobrante = una.status() === 409 ? primero : segundo;
      const otraVez = await page.request.post(ruta(sobrante.id), { data: { estado: 'titular' } });
      expect(otraVez.status(), 'Con el cupo lleno titular responde 409').toBe(409);
      const comoSuplente = await page.request.post(ruta(sobrante.id), { data: { estado: 'suplente' } });
      expect(comoSuplente.status(), 'Con el cupo lleno sí entra como suplente').toBe(201);
      expect((await comoSuplente.json() as Alta).orden_llegada, 'Ese suplente también lleva orden').toEqual(expect.any(Number));
    });
  } finally {
    await borrarFila('partidos', partido.id);
    await borrarJugadores(jugadores.map((jugador) => jugador.id));
  }
});

test.describe.serial('añadir jugador en el próximo partido', () => {
test('el admin añade como titular, suplente o baja', async ({ page }) => {
  test.setTimeout(120_000);
  const token = Date.now().toString(36);
  let partidoId = 0;
  let jugadores: JugadorCreado[] = [];

  try {
    partidoId = await crearProximo(page);
    const nombres = [
      `Alta ${token} titular`,
      `Alta ${token} suplente`,
      `Alta ${token} baja`,
    ];
    jugadores = await crearJugadores(nombres);
    const [titular, suplente, baja] = jugadores;
    await entrarAdmin(page);
    const proximo = new ProximoPartidoPage(page);

    await test.step('con la convocatoria vacía el admin elige el estado', async () => {
      await proximo.goto();
      await proximo.esperarSesion();
      await expect(proximo.ficha, 'La ficha es el partido de prueba').toHaveAttribute('data-partido-id', String(partidoId));
      await expect(proximo.buttonAgregarJugador, 'Sin equipos se puede añadir jugador').toBeVisible();
      await expect(proximo.buttonEditarFecha, 'Sigue la misma regla que editar la fecha').toBeVisible();

      await proximo.abrirBuscadorDeJugadores();
      await expect(proximo.page.getByTestId('alta-estado'), 'El diálogo muestra el estado').toBeVisible();
      await expect(proximo.estadoAlta('titular'), 'Con plazas libres arranca en titular').toHaveAttribute('aria-checked', 'true');
      await expect(proximo.buttonConfirmarAgregarJugador, 'El botón nombra el estado titular').toHaveText('Añadir como titular');
      await proximo.jugadorSearchInput.fill(titular.nombre);
      const opcion = proximo.jugadorOptions.filter({ hasText: titular.nombre });
      await expect(opcion, 'La búsqueda deja al jugador creado').toHaveCount(1);
      await opcion.click();
      await proximo.buttonConfirmarAgregarJugador.click();
      await expect(proximo.page.getByText(`${titular.nombre} añadido como titular`), 'El toast confirma el alta como titular').toBeVisible();
      await expect(fila(page, 'lista-titulares', titular.id), 'El jugador queda en titulares').toHaveCount(1);
      await expect(proximo.resumenTitulares, 'El cupo cuenta ese titular').toHaveText(`Titulares 1/${CUPO_TITULARES}`);
    });

    await test.step('suplente y baja no ocupan plaza de titular', async () => {
      await proximo.abrirBuscadorDeJugadores();
      await proximo.jugadorSearchInput.fill(suplente.nombre);
      await proximo.jugadorOptions.filter({ hasText: suplente.nombre }).click();
      await proximo.estadoAlta('suplente').click();
      await expect(proximo.buttonConfirmarAgregarJugador, 'El botón pasa a suplente').toHaveText('Añadir como suplente');
      await proximo.buttonConfirmarAgregarJugador.click();
      await expect(proximo.page.getByText(`${suplente.nombre} añadido como suplente`), 'El toast confirma el suplente').toBeVisible();
      await expect(fila(page, 'lista-suplentes', suplente.id), 'El jugador queda en suplentes').toHaveCount(1);
      await expect(proximo.resumenTitulares, 'El suplente no suma titular').toHaveText(`Titulares 1/${CUPO_TITULARES}`);

      await proximo.abrirBuscadorDeJugadores();
      await proximo.jugadorSearchInput.fill(baja.nombre);
      await proximo.jugadorOptions.filter({ hasText: baja.nombre }).click();
      await proximo.estadoAlta('baja').click();
      await expect(proximo.estadoAlta('baja'), 'Baja queda seleccionada').toHaveAttribute('aria-checked', 'true');
      await expect(proximo.buttonConfirmarAgregarJugador, 'El botón pasa a baja').toHaveText('Añadir como baja');
      await proximo.buttonConfirmarAgregarJugador.click();
      await expect(proximo.page.getByText(`${baja.nombre} añadido como baja`), 'El toast confirma la baja').toBeVisible();
      await proximo.page.getByTestId('ver-bajas').click();
      await expect(fila(page, 'lista-bajas', baja.id), 'El jugador queda en bajas').toHaveCount(1);
      await expect(proximo.resumenTitulares, 'La baja no suma titular').toHaveText(`Titulares 1/${CUPO_TITULARES}`);
    });

    await test.step('quien ya está en cualquier estado no vuelve a ofrecerse', async () => {
      await proximo.abrirBuscadorDeJugadores();
      await proximo.jugadorSearchInput.fill(baja.nombre);
      await expect(proximo.page.getByText('No se encontraron jugadores.'), 'Quien ya está de baja no sale en el buscador').toBeVisible();
      await expect(proximo.jugadorOptions.filter({ hasText: baja.nombre }), 'No hay opción para ese jugador').toHaveCount(0);
      await proximo.buttonCerrarAgregarJugador.click();
    });
  } finally {
    if (partidoId) await borrarFila('partidos', partidoId);
    await borrarJugadores(jugadores.map((jugador) => jugador.id));
  }
});

test('con 16 titulares el botón sigue, titular queda bloqueado y un 409 no cierra el diálogo', async ({ page }) => {
  test.setTimeout(120_000);
  const token = Date.now().toString(36);
  let partidoId = 0;
  let jugadores: JugadorCreado[] = [];

  try {
    partidoId = await crearProximo(page);
    const nombres = [
      ...Array.from({ length: CUPO_TITULARES }, (_, indice) => `Alta ${token} plaza-${indice}`),
      `Alta ${token} libre`,
      `Alta ${token} cierre`,
    ];
    jugadores = await crearJugadores(nombres);
    const plazas = jugadores.slice(0, CUPO_TITULARES);
    const libre = jugadores[CUPO_TITULARES];
    const cierre = jugadores[CUPO_TITULARES + 1];
    await apuntar(partidoId, plazas.slice(0, CUPO_TITULARES - 1).map((jugador) => jugador.id), 'titular');
    await entrarAdmin(page);
    const proximo = new ProximoPartidoPage(page);
    await proximo.goto();
    await proximo.esperarSesion();
    await expect(proximo.ficha, 'La ficha es el partido de prueba').toHaveAttribute('data-partido-id', String(partidoId));

    await test.step('si otro cubre la última plaza, el diálogo pasa a suplente y sigue abierto', async () => {
      await expect(proximo.buttonAgregarJugador, 'Con plazas libres también se puede añadir').toBeVisible();
      await proximo.abrirBuscadorDeJugadores();
      await expect(proximo.estadoAlta('titular'), 'Queda una plaza y titular arranca elegido').toHaveAttribute('aria-checked', 'true');
      await proximo.jugadorSearchInput.fill(libre.nombre);
      await proximo.jugadorOptions.filter({ hasText: libre.nombre }).click();
      const cierreRes = await page.request.post(`/api/partidos/${partidoId}/alineaciones/${cierre.id}`, {
        data: { estado: 'titular' },
      });
      expect(cierreRes.ok(), 'La última plaza se cubre por la API').toBeTruthy();
      await proximo.buttonConfirmarAgregarJugador.click();
      await expect(proximo.page.getByText('Las 16 plazas de titular ya están cubiertas'), 'El toast avisa del cupo').toBeVisible();
      await expect(proximo.jugadorSearchInput, 'El diálogo sigue abierto').toBeVisible();
      await expect(proximo.estadoAlta('titular'), 'Titular queda deshabilitado').toHaveAttribute('aria-disabled', 'true');
      await expect(proximo.estadoAlta('titular'), 'La opción muestra Completo').toContainText('Completo');
      await expect(proximo.notaCupoAlta, 'La nota explica el cupo').toHaveText('Las 16 plazas de titular están cubiertas');
      await expect(proximo.estadoAlta('suplente'), 'El selector pasa a suplente').toHaveAttribute('aria-checked', 'true');
      await expect(proximo.buttonConfirmarAgregarJugador, 'El botón ofrece suplente').toHaveText('Añadir como suplente');
      await proximo.estadoAlta('titular').click({ force: true });
      await expect(proximo.estadoAlta('suplente'), 'Pulsar titular completo no lo selecciona').toHaveAttribute('aria-checked', 'true');
      await proximo.buttonConfirmarAgregarJugador.click();
      await expect(proximo.page.getByText(`${libre.nombre} añadido como suplente`), 'Puede añadirlo como suplente').toBeVisible();
      await expect(fila(page, 'lista-suplentes', libre.id), 'El jugador queda de suplente').toHaveCount(1);
      await expect(proximo.resumenTitulares, 'Siguen 16 titulares').toHaveText(`Titulares ${CUPO_TITULARES}/${CUPO_TITULARES}`);
    });

    await test.step('con 16 titulares el botón de añadir sigue visible', async () => {
      await expect(proximo.buttonAgregarJugador, 'El cupo lleno no esconde añadir jugador').toBeVisible();
      await expect(proximo.buttonEditarFecha, 'Editar fecha sigue la misma regla').toBeVisible();
      await proximo.abrirBuscadorDeJugadores();
      await expect(proximo.estadoAlta('titular'), 'Al reabrir, titular sigue bloqueado').toHaveAttribute('aria-disabled', 'true');
      await expect(proximo.estadoAlta('suplente'), 'Al reabrir arranca en suplente').toHaveAttribute('aria-checked', 'true');
      await expect(proximo.notaCupoAlta, 'La nota sigue visible').toBeVisible();
      await proximo.buttonCerrarAgregarJugador.click();
    });
  } finally {
    if (partidoId) await borrarFila('partidos', partidoId);
    await borrarJugadores(jugadores.map((jugador) => jugador.id));
  }
});
});

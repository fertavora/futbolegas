import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { cuentaJugadorSecundario } from './helpers/cuentasJugador';
import { esperarSesionAsentada } from './helpers/esperarSesionAsentada';
import { AccesoJugadoresPage, AdministracionPage, PartidoDetallePage } from './pageobjects';

const cuentaJugador = cuentaJugadorSecundario();

type FilaPuntos = { jugadorId: number; equipoId: number; puntos: number };

type Marcador = {
  equipo1Id: number;
  equipo2Id: number;
  goles1: number | null;
  goles2: number | null;
  puntos: FilaPuntos[];
};

type PartidoCreado = {
  id: number;
  equipo1_id: number;
  equipo2_id: number;
  equipo1_goles: number | null;
  equipo2_goles: number | null;
};

function credencialesAdmin() {
  const email = process.env.TEST_USER_EMAIL;
  const password = process.env.TEST_USER_PASSWORD;
  expect(email, 'TEST_USER_EMAIL tiene que estar definido').toBeTruthy();
  expect(password, 'TEST_USER_PASSWORD tiene que estar definido').toBeTruthy();
  return { email: email!, password: password! };
}

// Pasado reciente en el calendario de la liga, con minuto distinto en cada
// intento para no chocar con partidos.fecha.
function fechaPasada(intento: number): string {
  const hoy = nowInLeagueTimezone().slice(0, 10);
  const [anio, mes, dia] = hoy.split('-').map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  fecha.setUTCDate(fecha.getUTCDate() - 1 - (intento % 4));
  const minuto = (intento * 7 + Math.floor(Math.random() * 7)) % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${fecha.getUTCFullYear()}-${pad(fecha.getUTCMonth() + 1)}-${pad(fecha.getUTCDate())}T18:${pad(minuto)}:00`;
}

function navegacionInterrumpida(error: unknown): boolean {
  return error instanceof Error && error.message.includes('interrupted by another navigation');
}

async function entrarComoAdmin(page: Page) {
  const { email, password } = credencialesAdmin();
  const pantalla = new AdministracionPage(page);
  // Al salir de la ficha, Next a veces sigue navegando a ese partido y
  // corta el goto de /login. Es el mismo corte que abrirFicha ya reintenta.
  for (let intento = 0; intento < 3; intento++) {
    try {
      await pantalla.goto();
      break;
    } catch (error) {
      if (intento === 2 || !navegacionInterrumpida(error)) throw error;
    }
  }
  await pantalla.login(email, password);
  await page.waitForURL('**/administracion');
  await expect(page.getByTestId('titleProximoPartido'), 'El panel de administración termina de cargar').toBeVisible();
}

async function entrarComoJugador(page: Page) {
  const acceso = new AccesoJugadoresPage(page);
  await acceso.goto();
  await acceso.entrar(cuentaJugador.email, cuentaJugador.password);
  await page.waitForURL((url) => url.pathname !== '/acceso-jugadores');
  await esperarSesionAsentada(page);
  await expect(page, 'El jugador no acaba en administración').not.toHaveURL(/\/administracion/);
}

async function crearPartidoPasado(page: Page): Promise<PartidoCreado> {
  let fila: PartidoCreado | undefined;
  for (let intento = 0; intento < 8 && !fila; intento++) {
    const respuesta = await page.request.post('/api/partidos', { data: { date: fechaPasada(intento) } });
    if (respuesta.status() === 409) continue;
    const texto = await respuesta.text();
    expect(respuesta.ok(), `El alta del partido responde OK (${respuesta.status()} ${texto})`).toBeTruthy();
    const cuerpo = JSON.parse(texto) as PartidoCreado | PartidoCreado[];
    fila = Array.isArray(cuerpo) ? cuerpo[0] : cuerpo;
  }
  expect(fila, 'Se obtiene el partido creado').toBeTruthy();
  expect(fila!.equipo1_goles, 'El equipo 1 nace sin goles').toBeNull();
  expect(fila!.equipo2_goles, 'El equipo 2 nace sin goles').toBeNull();

  const jugadoresRes = await page.request.get('/api/jugadores');
  expect(jugadoresRes.ok(), 'La lista de jugadores responde OK').toBeTruthy();
  const jugadores = ((await jugadoresRes.json()).data as { id: number }[]).slice(0, 2);
  expect(jugadores.length, 'Hacen falta dos jugadores').toBe(2);

  try {
    for (const jugador of jugadores) {
      const alta = await page.request.post(`/api/partidos/${fila!.id}/alineaciones/${jugador.id}`);
      expect(alta.ok(), 'La convocatoria responde OK').toBeTruthy();
    }
    const armado = await page.request.patch(`/api/partidos/${fila!.id}/alineaciones`, {
      data: {
        equipo1: { id: fila!.equipo1_id, jugadores: [{ id: jugadores[0].id }] },
        equipo2: { id: fila!.equipo2_id, jugadores: [{ id: jugadores[1].id }] },
      },
    });
    expect(armado.ok(), 'Asignar los equipos responde OK').toBeTruthy();
  } catch (error) {
    await borrarPartido(page, fila!.id);
    throw error;
  }

  return fila!;
}

// La select de alineaciones no tiene ORDER BY. Dos lecturas del mismo partido
// pueden traer las mismas filas en distinto orden, y toEqual compara por posición.
function ordenarPuntos(filas: FilaPuntos[]): FilaPuntos[] {
  return [...filas].sort((a, b) => a.jugadorId - b.jugadorId || a.equipoId - b.equipoId);
}

async function borrarPartido(page: Page, id: number) {
  await entrarComoAdmin(page);
  const lectura = await page.request.get(`/api/partidos/${id}/alineaciones`);
  if (lectura.ok()) {
    const json = await lectura.json();
    const convocados = (json.data?.alineaciones ?? []) as { jugador: { id: number } }[];
    for (const fila of convocados) {
      const baja = await page.request.delete(`/api/partidos/${id}/alineaciones/${fila.jugador.id}`);
      expect(baja.ok() || baja.status() === 404, 'Se quita la convocatoria de prueba').toBeTruthy();
    }
  }
  const res = await page.request.delete(`/api/partidos/${id}`);
  if (res.status() === 404) return;
  const texto = await res.text();
  expect(res.ok(), `El admin borra el partido de prueba (${res.status()} ${texto})`).toBeTruthy();
}

async function leerMarcador(request: APIRequestContext, partidoId: number): Promise<Marcador> {
  const res = await request.get(`/api/partidos/${partidoId}/alineaciones`);
  expect(res.ok(), 'La lectura del partido responde OK').toBeTruthy();
  const json = await res.json();
  const partido = json.data.partido;
  const alineaciones = json.data.alineaciones as {
    puntos: number;
    equipo: { id: number } | null;
    jugador: { id: number };
  }[];

  return {
    equipo1Id: partido.equipo1.id,
    equipo2Id: partido.equipo2.id,
    goles1: partido.equipo1_goles,
    goles2: partido.equipo2_goles,
    puntos: ordenarPuntos(alineaciones.map((fila) => ({
      jugadorId: fila.jugador.id,
      equipoId: fila.equipo?.id ?? 0,
      puntos: fila.puntos,
    }))),
  };
}

function cuerpo(marcador: Marcador, goles1: number, goles2: number) {
  return {
    equipo1_goles: goles1,
    equipo2_goles: goles2,
    equipo1: { id: marcador.equipo1Id },
    equipo2: { id: marcador.equipo2Id },
  };
}

async function abrirFicha(page: Page, partidoId: number) {
  const detalle = new PartidoDetallePage(page);
  for (let intento = 0; intento < 3; intento++) {
    try {
      await detalle.goto(partidoId);
    } catch (error) {
      if (intento === 2) throw error;
      continue;
    }
    if (page.url().includes(`/partidoDetalle/${partidoId}`)) break;
  }
  await detalle.isReady();
  await expect(page.getByTestId('partido-detalle'), 'La ficha ya resolvió la sesión').toHaveAttribute('data-auth-resuelta', 'true');
  return detalle;
}

test.describe('Guardar resultado', () => {
  test('un partido recién creado, ya pasado, deja guardar el resultado al admin', async ({ page }) => {
    await test.step('entra como administrador', async () => {
      await entrarComoAdmin(page);
    });

    let partidoId = 0;
    try {
      const creado = await test.step('crea el partido por la API, con la fecha ya pasada', async () => {
        return crearPartidoPasado(page);
      });
      partidoId = creado.id;

      await test.step('el administrador ve Guardar resultado', async () => {
        const ficha = await abrirFicha(page, partidoId);
        await expect(ficha.abrirGuardar, 'Con goles vacíos y la fecha pasada aparece Guardar resultado').toBeVisible();
      });
    } finally {
      if (partidoId) await borrarPartido(page, partidoId);
    }
  });

  test('sin sesión responde 401 y no modifica el marcador', async ({ page, request }) => {
    await entrarComoAdmin(page);
    const partidoId = (await crearPartidoPasado(page)).id;
    try {
      await page.context().clearCookies();
      const antes = await leerMarcador(request, partidoId);

      await test.step('la ficha pública no ofrece guardar el resultado', async () => {
        const detalle = await abrirFicha(page, partidoId);
        await expect(detalle.campo, 'El resumen del partido sigue siendo público').toBeVisible();
        await expect(detalle.abrirGuardar, 'Sin sesión no aparece Guardar resultado').toHaveCount(0);
      });

      await test.step('el POST anónimo responde 401', async () => {
        const res = await request.post(`/api/partidos/${partidoId}`, {
          data: cuerpo(antes, 4, 2),
        });
        expect(res.status(), 'Sin sesión debe responder 401').toBe(401);
      });

      await test.step('los goles y los puntos siguen igual', async () => {
        const despues = await leerMarcador(request, partidoId);
        expect(despues.goles1, 'Los goles del equipo 1 no cambian').toEqual(antes.goles1);
        expect(despues.goles2, 'Los goles del equipo 2 no cambian').toEqual(antes.goles2);
        expect(despues.puntos, 'Los puntos de la alineación no cambian').toEqual(antes.puntos);
      });
    } finally {
      await borrarPartido(page, partidoId);
    }
  });

  test('un jugador con sesión responde 403 y no modifica el marcador', async ({ page, request }) => {
    await entrarComoAdmin(page);
    const partidoId = (await crearPartidoPasado(page)).id;
    try {
      const antes = await leerMarcador(request, partidoId);

      await test.step('entra un jugador con la cuenta de prueba', async () => {
        await page.context().clearCookies();
        await entrarComoJugador(page);
      });

      await test.step('la ficha no le ofrece guardar el resultado', async () => {
        const detalle = await abrirFicha(page, partidoId);
        await expect(detalle.abrirGuardar, 'Un jugador no ve Guardar resultado').toHaveCount(0);
      });

      await test.step('el POST con su sesión responde 403', async () => {
        const res = await page.request.post(`/api/partidos/${partidoId}`, {
          data: cuerpo(antes, 4, 2),
        });
        expect(res.status(), 'Un jugador no admin debe recibir 403').toBe(403);
      });

      await test.step('los goles y los puntos siguen igual', async () => {
        const despues = await leerMarcador(request, partidoId);
        expect(despues.goles1, 'Los goles del equipo 1 no cambian').toEqual(antes.goles1);
        expect(despues.goles2, 'Los goles del equipo 2 no cambian').toEqual(antes.goles2);
        expect(despues.puntos, 'Los puntos de la alineación no cambian').toEqual(antes.puntos);
      });
    } finally {
      await borrarPartido(page, partidoId);
    }
  });

  test('el administrador guarda el resultado desde la ficha', async ({ page, request }) => {
    await test.step('entra como administrador', async () => {
      await entrarComoAdmin(page);
    });

    const partidoId = (await crearPartidoPasado(page)).id;
    try {
      const detalle = await test.step('el administrador ve el formulario', async () => {
        const ficha = await abrirFicha(page, partidoId);
        await expect(ficha.abrirGuardar, 'El administrador ve Guardar resultado').toBeVisible();
        return ficha;
      });

      await test.step('guarda un marcador de 4-2', async () => {
        await detalle.abrirGuardar.click();
        await detalle.golesEquipo1.fill('4');
        await detalle.golesEquipo2.fill('2');
        await detalle.guardar.click();
        await expect(page.getByText('Resultado guardado correctamente.'), 'Confirma que el resultado se guardó').toBeVisible();
      });

      await test.step('los goles y los puntos quedan persistidos', async () => {
        const marcador = await leerMarcador(request, partidoId);
        expect(marcador.goles1, 'El equipo 1 queda con 4 goles').toBe(4);
        expect(marcador.goles2, 'El equipo 2 queda con 2 goles').toBe(2);

        const ganadores = marcador.puntos.filter((fila) => fila.equipoId === marcador.equipo1Id);
        const perdedores = marcador.puntos.filter((fila) => fila.equipoId === marcador.equipo2Id);
        expect(ganadores.length, 'Hay jugadores en el equipo que gana').toBeGreaterThan(0);
        expect(perdedores.length, 'Hay jugadores en el equipo que pierde').toBeGreaterThan(0);
        for (const fila of ganadores) {
          expect(fila.puntos, 'Quien gana suma 5 puntos').toBe(5);
        }
        for (const fila of perdedores) {
          expect(fila.puntos, 'Quien pierde suma 1 punto').toBe(1);
        }
      });
    } finally {
      await borrarPartido(page, partidoId);
    }
  });
});

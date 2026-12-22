import { expect, test, type Page } from '@playwright/test';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { MINIMO_TITULARES_ARMAR_EQUIPOS } from '@/lib/equiposArmados';
import { borrarFila, equiposYTemporadaActual, headersAdmin } from './helpers/partidoDePrueba';
import { esperarSesionAsentada } from './helpers/esperarSesionAsentada';
import { cuentaJugadorPrincipal, cuentaJugadorSecundario } from './helpers/cuentasJugador';
import { AccesoJugadoresPage, AdministracionPage, HeaderPage, ProximoPartidoPage } from './pageobjects';

type PartidoDePrueba = { id: number; equipo1Id: number; equipo2Id: number };

function credencialesAdmin() {
  return {
    email: process.env.TEST_USER_EMAIL || 'admin@litoralbeach.com',
    password: process.env.TEST_USER_PASSWORD || 'password123',
  };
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

async function perfilId(page: Page): Promise<number> {
  const response = await page.request.get('/api/perfil');
  expect(response.ok(), 'El perfil de la sesión responde').toBeTruthy();
  const body = await response.json() as { data?: { id?: number } };
  expect(body.data?.id, 'La cuenta de prueba tiene ficha').toEqual(expect.any(Number));
  return body.data!.id!;
}

async function entrarJugador(page: Page, cuenta: { email: string; password: string }) {
  const acceso = new AccesoJugadoresPage(page);
  for (let intento = 0; intento < 3; intento += 1) {
    try {
      await acceso.goto();
      break;
    } catch (error) {
      const interrumpida = error instanceof Error && error.message.includes('interrupted by another navigation');
      if (intento === 2 || !interrumpida) throw error;
    }
  }
  await acceso.entrar(cuenta.email, cuenta.password);
  await page.waitForURL((url) => url.pathname !== '/acceso-jugadores');
  await esperarSesionAsentada(page);
}

async function abrir(page: Page, ruta: string) {
  const destino = new URL(ruta, 'http://localhost').pathname;
  let ultimo: unknown;
  for (let intento = 0; intento < 3; intento += 1) {
    try {
      await page.goto(ruta, { waitUntil: 'domcontentloaded' });
    } catch (error) {
      ultimo = error;
      const mensaje = error instanceof Error ? error.message : String(error);
      if (!mensaje.includes('interrupted') || intento === 2) throw error;
      continue;
    }
    if (new URL(page.url()).pathname === destino) return;
    ultimo = new Error(`La navegación acabó en ${page.url()}`);
  }
  throw ultimo instanceof Error ? ultimo : new Error(`No se pudo abrir ${ruta}`);
}

async function entrarAdmin(page: Page) {
  const { email, password } = credencialesAdmin();
  const pantalla = new AdministracionPage(page);
  await pantalla.goto();
  await pantalla.login(email, password);
  await page.waitForURL('**/administracion');
}

async function cerrarSesion(page: Page) {
  const header = new HeaderPage(page);
  await header.abrirMenu();
  await header.menuCerrarSesion.click();
  await header.buttonConfirmarCerrarSesion.click();
  await expect(header.linkEntrar, 'La sesión queda cerrada').toBeVisible();
}

async function crearCercano(page: Page): Promise<PartidoDePrueba> {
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
    expect(respuesta.ok, `El partido cercano debe crearse (${respuesta.status} ${body.slice(0, 180)})`).toBeTruthy();
    const [partido] = JSON.parse(body) as { id: number }[];
    return { id: partido.id, equipo1Id, equipo2Id };
  }
  throw new Error(`No hubo una hora libre para el partido cercano (${ultimo.slice(0, 180)})`);
}

async function crearJugadoresDePrueba(cantidad: number): Promise<number[]> {
  const inicio = 10000 + (Date.now() % 50000);
  const respuesta = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/jugadores`, {
    method: 'POST',
    headers: await headersAdmin(),
    body: JSON.stringify(Array.from({ length: cantidad }, (_, indice) => ({
      nombre: `Prueba ${inicio}-${indice}`,
      dorsal: inicio + indice,
    }))),
  });
  const body = await respuesta.text();
  expect(respuesta.ok, `Los jugadores de prueba deben crearse (${respuesta.status} ${body.slice(0, 180)})`).toBeTruthy();
  return (JSON.parse(body) as { id: number }[]).map((fila) => fila.id);
}

async function borrarJugadoresDePrueba(ids: number[]) {
  for (const id of ids) {
    await borrarFila('jugadores', id);
  }
}

test('con los equipos guardados el próximo partido muestra el campo', async ({ page }) => {
  test.setTimeout(180_000);
  let partidoId = 0;
  let titularId = 0;
  let suplenteId = 0;
  let jugadoresExtra: number[] = [];
  let equipoTitular = { id: 0, nombre: '', color: '', camiseta: null as string | null };

  try {
    await test.step('las dos cuentas de prueba tienen ficha', async () => {
      await entrarJugador(page, cuentaJugadorPrincipal());
      titularId = await perfilId(page);
      await cerrarSesion(page);
      await entrarJugador(page, cuentaJugadorSecundario());
      suplenteId = await perfilId(page);
      expect(suplenteId, 'Las dos fichas son distintas').not.toBe(titularId);
      await cerrarSesion(page);
    });

    const partido = await crearCercano(page);
    partidoId = partido.id;
    jugadoresExtra = await crearJugadoresDePrueba(MINIMO_TITULARES_ARMAR_EQUIPOS - 1);
    const titulares = [titularId, ...jugadoresExtra];
    const lado1 = titulares.slice(0, Math.ceil(titulares.length / 2));
    const lado2 = titulares.slice(lado1.length);

    await test.step('la convocatoria del partido de prueba', async () => {
      const alta = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/alineaciones`, {
        method: 'POST',
        headers: await headersAdmin(),
        body: JSON.stringify([
          ...titulares.map((jugadorId) => ({ partido_id: partido.id, jugador_id: jugadorId, estado: 'titular' })),
          { partido_id: partido.id, jugador_id: suplenteId, estado: 'suplente' },
        ]),
      });
      const altaBody = await alta.text();
      expect(alta.ok, `La convocatoria debe crearse (${alta.status} ${altaBody.slice(0, 180)})`).toBeTruthy();
    });

    await test.step('un jugador no ve editar fecha ni armar equipos', async () => {
      await entrarJugador(page, cuentaJugadorPrincipal());
      const pagina = new ProximoPartidoPage(page);
      await pagina.goto();
      await pagina.esperarSesion();
      await expect(pagina.ficha, 'La ficha es el partido más cercano').toHaveAttribute('data-partido-id', String(partido.id));
      await expect(pagina.buttonEditarFecha, 'Un jugador no edita la fecha').toHaveCount(0);
      await expect(pagina.buttonArmarEquipos, 'Un jugador no arma equipos').toHaveCount(0);
      await cerrarSesion(page);
    });

    await test.step('el admin ve los botones mientras no hay lados', async () => {
      await entrarAdmin(page);
      const pagina = new ProximoPartidoPage(page);
      await pagina.goto();
      await pagina.esperarSesion();
      await expect(pagina.ficha, 'La ficha es el partido más cercano').toHaveAttribute('data-partido-id', String(partido.id));
      await expect(pagina.fecha, 'Se mantiene la cabecera').toBeVisible();
      await expect(pagina.listas, 'Todavía se listan los inscritos').toBeVisible();
      await expect(page.getByTestId('campo'), 'Sin equipos no hay campo').toHaveCount(0);
      await expect(pagina.buttonEditarFecha, 'Sin lados el admin edita la fecha').toBeVisible();
      await expect(pagina.buttonAgregarJugador, 'Sin lados el admin puede añadir jugadores').toBeVisible();
      await expect(pagina.buttonArmarEquipos, 'Sin lados y con el mínimo de titulares el admin arma equipos').toBeVisible();

      await abrir(page, `/partidoDetalle/${partido.id}`);
      await expect(page.getByTestId('partido-detalle'), 'El detalle termina de resolver la sesión').toHaveAttribute('data-auth-resuelta', 'true');
      await expect(page.getByTestId('armar-equipos-button'), 'En el detalle el admin sigue pudiendo armar equipos').toBeVisible();
      await abrir(page, '/administracion');
      await expect(page.getByTestId('cambiarFechaPartido'), 'En administración se sigue pudiendo cambiar la fecha').toBeVisible();

      const armado = await page.request.patch(`/api/partidos/${partido.id}/alineaciones`, {
        data: {
          equipo1: { id: partido.equipo1Id, jugadores: lado1.map((id) => ({ id })) },
          equipo2: { id: partido.equipo2Id, jugadores: lado2.map((id) => ({ id })) },
        },
      });
      expect(armado.ok(), 'Guardar los equipos responde OK').toBeTruthy();
      const ficha = await page.request.get(`/api/partidos/${partido.id}/alineaciones`);
      expect(ficha.ok(), 'La ficha con equipos responde').toBeTruthy();
      const cuerpo = await ficha.json() as { data: { partido: { equipo1: { id: number; nombre: string; color: string; camiseta: string | null }; equipo2: { id: number; nombre: string; color: string; camiseta: string | null } } } };
      const ladoTitular = [cuerpo.data.partido.equipo1, cuerpo.data.partido.equipo2].find((equipo) => equipo.id === partido.equipo1Id);
      expect(ladoTitular, 'El titular está en un equipo del partido').toBeTruthy();
      equipoTitular = {
        id: ladoTitular!.id,
        nombre: ladoTitular!.nombre,
        color: ladoTitular!.color.toLowerCase(),
        camiseta: ladoTitular!.camiseta,
      };
    });

    await test.step('con los equipos guardados el admin consulta el campo sin esas acciones', async () => {
      const pagina = new ProximoPartidoPage(page);
      await pagina.goto();
      await pagina.esperarSesion();
      await expect(pagina.ficha, 'Sigue siendo el partido creado').toHaveAttribute('data-partido-id', String(partidoId));
      await expect(page.getByTestId('campo'), 'El admin ve el campo').toBeVisible();
      await expect(page.getByTestId('suplentes-campo'), 'Los suplentes quedan debajo del campo').toBeVisible();
      await expect(pagina.buttonEditarFecha, 'Con los equipos armados no se edita la fecha').toHaveCount(0);
      await expect(pagina.buttonAgregarJugador, 'Con los equipos armados no se añaden jugadores').toHaveCount(0);
      await expect(pagina.buttonArmarEquipos, 'Con los equipos armados no se arman otra vez').toHaveCount(0);
    });

    await test.step('el titular ve el campo, el aviso rosa y las pastillas de inicio', async () => {
      await cerrarSesion(page);
      await entrarJugador(page, cuentaJugadorPrincipal());
      await page.goto('/');
      const tarjeta = page.getByTestId('proximoPartidoDiv');
      await expect(tarjeta, 'Inicio señala el mismo partido').toHaveAttribute('data-partido-id', String(partidoId));
      await expect(page.getByTestId('pill-equipos-armados'), 'Inicio avisa de que los equipos están armados').toHaveText('Equipos armados');
      await expect(page.getByTestId('pill-juegas-equipo'), 'Inicio dice el equipo del titular').toHaveText(`Juegas en ${equipoTitular.nombre}`);
      expect(
        (await page.getByTestId('pill-juegas-equipo').getAttribute('data-color'))?.toLowerCase(),
        'La pastilla usa el color del equipo',
      ).toBe(equipoTitular.color.toLowerCase());

      const pagina = new ProximoPartidoPage(page);
      await pagina.goto();
      await pagina.esperarSesion();
      await expect(pagina.ficha, 'Sigue siendo el partido creado').toHaveAttribute('data-partido-id', String(partidoId));
      await expect(pagina.buttonEditarFecha, 'El titular no edita la fecha').toHaveCount(0);
      await expect(pagina.buttonArmarEquipos, 'El titular no arma equipos').toHaveCount(0);
      await expect(pagina.fecha, 'La cabecera sigue visible').toBeVisible();
      await expect(pagina.listas, 'La lista de inscritos ya no se muestra').toHaveCount(0);
      await expect(page.getByTestId('campo'), 'El campo ocupa el sitio de la lista').toBeVisible();
      await expect(page.getByTestId('aviso-equipo'), 'El aviso usa el nombre del equipo').toHaveText(`Juegas en ${equipoTitular.nombre}`);
      expect(
        (await page.getByTestId('aviso-equipo').getAttribute('data-color'))?.toLowerCase(),
        'El aviso lleva el color del equipo',
      ).toBe(equipoTitular.color.toLowerCase());
      const tarjetaPropia = page.locator('[data-testid="jugador-campo"][data-jugador-id="' + titularId + '"]');
      await expect(tarjetaPropia, 'La tarjeta del titular lleva anillo').toHaveAttribute('data-destacado', 'true');
      const camiseta = page.locator(`[data-testid="campo-equipo"][data-equipo-id="${equipoTitular.id}"] [data-testid="camiseta-equipo"]`);
      if (equipoTitular.camiseta) {
        await expect(camiseta, 'Con PNG el campo usa esa camiseta').toHaveAttribute('data-src', equipoTitular.camiseta);
      } else {
        expect(
          (await camiseta.getAttribute('data-color'))?.toLowerCase(),
          'Sin PNG el campo tiñe el SVG',
        ).toBe(equipoTitular.color.toLowerCase());
      }
      await expect(page.getByTestId('suplentes-campo'), 'Los suplentes quedan debajo del campo').toBeVisible();
    });

    await test.step('el suplente ve su aviso y no sale en el campo', async () => {
      await cerrarSesion(page);
      await entrarJugador(page, cuentaJugadorSecundario());
      const pagina = new ProximoPartidoPage(page);
      await pagina.goto();
      await pagina.esperarSesion();
      await expect(pagina.ficha, 'El suplente abre el mismo partido').toHaveAttribute('data-partido-id', String(partidoId));
      await expect(pagina.buttonEditarFecha, 'El suplente no edita la fecha').toHaveCount(0);
      await expect(pagina.buttonArmarEquipos, 'El suplente no arma equipos').toHaveCount(0);
      await expect(page.getByTestId('aviso-equipo'), 'El suplente lee su aviso').toHaveText('Estás de suplente');
      await expect(page.getByTestId('aviso-equipo'), 'El tono es de suplente').toHaveAttribute('data-tono', 'suplente');
      const fila = page.locator('[data-testid="suplente-campo"][data-jugador-id="' + suplenteId + '"]');
      await expect(fila, 'La fila del suplente usa su id').toHaveCount(1);
      await expect(
        page.locator('[data-testid="jugador-campo"][data-jugador-id="' + suplenteId + '"]'),
        'El suplente no ocupa una tarjeta del campo',
      ).toHaveCount(0);
    });
  } finally {
    if (partidoId) {
      await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/alineaciones?partido_id=eq.${partidoId}`, {
        method: 'DELETE',
        headers: await headersAdmin(),
      });
      await borrarFila('partidos', partidoId);
    }
    await borrarJugadoresDePrueba(jugadoresExtra);
  }
});

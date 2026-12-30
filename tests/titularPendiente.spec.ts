import { expect, test, type Page } from '@playwright/test';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { CUPO_TITULARES } from '@/lib/inscripcionPartido';
import { adminRest } from './helpers/adminRest';
import { cuentaJugadorPrincipal, cuentaJugadorSecundario } from './helpers/cuentasJugador';
import { esperarSesionAsentada } from './helpers/esperarSesionAsentada';
import { borrarFila, crearPartidoDePrueba, equiposYTemporadaActual, headersAdmin } from './helpers/partidoDePrueba';
import { AccesoJugadoresPage, AdministracionPage, ArmarEquiposPage, HeaderPage, ProximoPartidoPage } from './pageobjects';

type FilaAlta = {
  estado: string;
  orden_llegada: number | null;
  pendiente_confirmacion: boolean;
  baja_titular_en: string | null;
};

function credencialesAdmin() {
  return {
    email: process.env.TEST_USER_EMAIL || 'admin@futbolegas.com',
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

async function entrarJugador(page: Page, cuenta: { email: string; password: string }) {
  const acceso = new AccesoJugadoresPage(page);
  await acceso.goto();
  await acceso.entrar(cuenta.email, cuenta.password);
  await page.waitForURL((url) => url.pathname !== '/acceso-jugadores');
  await esperarSesionAsentada(page);
}

async function cerrarSesion(page: Page) {
  const header = new HeaderPage(page);
  await header.abrirMenu();
  await header.menuCerrarSesion.click();
  await header.buttonConfirmarCerrarSesion.click();
  await expect(header.linkEntrar, 'La sesión queda cerrada').toBeVisible();
}

async function perfilId(page: Page): Promise<number> {
  const response = await page.request.get('/api/perfil');
  expect(response.ok(), 'El perfil de la sesión responde').toBeTruthy();
  const body = await response.json() as { data?: { id?: number } };
  expect(body.data?.id, 'La cuenta tiene ficha').toEqual(expect.any(Number));
  return body.data!.id!;
}

async function crearJugadores(cantidad: number): Promise<number[]> {
  const base = 50000 + (Date.now() % 10000);
  const response = await adminRest('/rest/v1/jugadores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(Array.from({ length: cantidad }, (_, indice) => ({
      nombre: `Pendiente ${base}-${indice}`,
      dorsal: base + indice,
    }))),
  });
  expect(response.ok, `Los jugadores de prueba deben crearse (${response.status})`).toBeTruthy();
  return (await response.json() as { id: number }[]).map((fila) => fila.id);
}

async function borrarJugadores(ids: number[]) {
  for (const id of ids) await borrarFila('jugadores', id);
}

async function insertar(
  partidoId: number,
  filas: { jugador_id: number; estado: 'titular' | 'suplente' | 'baja'; pendiente_confirmacion?: boolean; equipo_id?: number }[],
) {
  const response = await adminRest('/rest/v1/alineaciones', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(filas.map((fila) => ({ partido_id: partidoId, ...fila }))),
  });
  expect(response.ok, `La convocatoria de prueba debe crearse (${response.status})`).toBeTruthy();
}

async function leer(partidoId: number, jugadorId: number): Promise<FilaAlta> {
  const response = await adminRest(
    `/rest/v1/alineaciones?select=estado,orden_llegada,pendiente_confirmacion,baja_titular_en&partido_id=eq.${partidoId}&jugador_id=eq.${jugadorId}`,
  );
  expect(response.ok, 'La alineación se puede leer').toBeTruthy();
  const filas = await response.json() as FilaAlta[];
  expect(filas, 'Hay una fila').toHaveLength(1);
  return filas[0];
}

function diaSiguiente(dia: string): string {
  const [year, month, day] = dia.split('-').map(Number);
  const fecha = new Date(Date.UTC(year, month - 1, day));
  fecha.setUTCDate(fecha.getUTCDate() + 1);
  return fecha.toISOString().slice(0, 10);
}

async function crearAbierto(page: Page): Promise<number> {
  const { equipo1Id, equipo2Id, temporada } = await equiposYTemporadaActual(page);
  const dia = diaSiguiente(nowInLeagueTimezone().slice(0, 10));
  expect(temporada.fecha_fin == null || dia <= temporada.fecha_fin, 'La temporada cubre el día siguiente').toBeTruthy();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  let ultimo = '';
  for (let intento = 0; intento < 12; intento += 1) {
    const segundo = String((Date.now() + intento) % 60).padStart(2, '0');
    const fecha = `${dia}T18:${String(intento % 60).padStart(2, '0')}:${segundo}`;
    const respuesta = await fetch(`${url}/rest/v1/partidos`, {
      method: 'POST',
      headers: await headersAdmin(),
      body: JSON.stringify({
        fecha,
        temporada_id: temporada.id,
        equipo1_id: equipo1Id,
        equipo2_id: equipo2Id,
      }),
    });
    const body = await respuesta.text();
    if (respuesta.status === 409 || body.includes('23505')) {
      ultimo = body;
      continue;
    }
    expect(respuesta.ok, `El partido abierto debe crearse (${respuesta.status})`).toBeTruthy();
    return (JSON.parse(body) as { id: number }[])[0].id;
  }
  throw new Error(`No hubo hora libre (${ultimo.slice(0, 160)})`);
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

async function crearProximo(page: Page): Promise<number> {
  const ahora = nowInLeagueTimezone();
  const listado = await page.request.get('/api/partidos');
  expect(listado.ok(), 'El listado de partidos responde').toBeTruthy();
  const futuros = ((await listado.json()).data ?? [] as { fecha: string; equipo1_goles: number | null; equipo2_goles: number | null }[])
    .filter((partido: { fecha: string; equipo1_goles: number | null; equipo2_goles: number | null }) => partido.fecha > ahora && (partido.equipo1_goles == null || partido.equipo2_goles == null))
    .map((partido: { fecha: string }) => partido.fecha)
    .sort();
  const fecha = sumarSegundos(ahora, 30 * 60);
  const candidataBase = !futuros[0] || fecha < futuros[0] ? fecha : sumarSegundos(ahora, 60);
  const { equipo1Id, equipo2Id, temporada } = await equiposYTemporadaActual(page);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  for (let intento = 0; intento < 12; intento += 1) {
    const candidata = sumarSegundos(candidataBase, intento);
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
    if (respuesta.status === 409 || body.includes('23505')) continue;
    expect(respuesta.ok, `El próximo partido debe crearse (${respuesta.status})`).toBeTruthy();
    return (JSON.parse(body) as { id: number }[])[0].id;
  }
  throw new Error('No hubo una hora libre para el próximo partido');
}

test('promover un suplente ocupa plaza, y el jugador confirma o se da de baja', async ({ page }) => {
  test.setTimeout(120_000);
  const partidoId = await crearAbierto(page);
  const extras = await crearJugadores(CUPO_TITULARES + 1);
  let principalId = 0;
  let secundarioId = 0;

  try {
    await test.step('las dos cuentas de jugador tienen ficha', async () => {
      await entrarJugador(page, cuentaJugadorPrincipal());
      principalId = await perfilId(page);
      await cerrarSesion(page);
      await entrarJugador(page, cuentaJugadorSecundario());
      secundarioId = await perfilId(page);
      expect(secundarioId, 'Las fichas son distintas').not.toBe(principalId);
      await cerrarSesion(page);
    });

    await insertar(partidoId, [
      { jugador_id: principalId, estado: 'suplente' },
      { jugador_id: secundarioId, estado: 'suplente' },
      { jugador_id: extras[0], estado: 'titular' },
    ]);

    await test.step('el admin pasa a un suplente a titular pendiente y rechaza a quien ya es titular', async () => {
      await entrarAdmin(page);
      const promovido = await page.request.patch(`/api/partidos/${partidoId}/alineaciones/${principalId}`, {
        data: { accion: 'promover_titular' },
      });
      expect(promovido.ok(), 'Promover al suplente responde OK').toBeTruthy();
      const cuerpo = await promovido.json() as { pendiente_confirmacion?: boolean; notificacion?: unknown };
      expect(cuerpo.pendiente_confirmacion, 'La respuesta marca la confirmación pendiente').toBe(true);
      expect(cuerpo.notificacion, 'La respuesta no espera a que el push salga').toBeUndefined();
      const fila = await leer(partidoId, principalId);
      expect(fila.estado, 'Pasa a titular').toBe('titular');
      expect(fila.pendiente_confirmacion, 'Queda a confirmar').toBe(true);
      expect(fila.orden_llegada, 'Deja el orden de suplente').toBeNull();
      expect(fila.baja_titular_en, 'Promover no abre el aviso de baja').toBeNull();

      const noSuplente = await page.request.patch(`/api/partidos/${partidoId}/alineaciones/${extras[0]}`, {
        data: { accion: 'promover_titular' },
      });
      expect(noSuplente.status(), 'Quien ya es titular no se promueve').toBe(409);
      expect((await noSuplente.json() as { code?: string }).code, 'El código distingue que no es suplente').toBe('no_es_suplente');

      const invalida = await page.request.patch(`/api/partidos/${partidoId}/alineaciones/${secundarioId}`, {
        data: { accion: 'otra' },
      });
      expect(invalida.status(), 'Otra acción no vale').toBe(400);
    });

    await test.step('con 16 titulares el suplente no entra', async () => {
      // principal ya es titular y extras[0] también: faltan 14 para llegar a 16.
      await insertar(partidoId, extras.slice(1, CUPO_TITULARES - 1).map((jugadorId) => ({
        jugador_id: jugadorId,
        estado: 'titular' as const,
      })));
      const lleno = await page.request.patch(`/api/partidos/${partidoId}/alineaciones/${secundarioId}`, {
        data: { accion: 'promover_titular' },
      });
      expect(lleno.status(), 'El cupo lleno responde 409').toBe(409);
      expect((await lleno.json() as { code?: string }).code, 'El código es el cupo de titulares').toBe('cupo_titulares');
      const sigue = await leer(partidoId, secundarioId);
      expect(sigue.estado, 'Sigue de suplente').toBe('suplente');
      expect(sigue.pendiente_confirmacion, 'No queda marcado').toBe(false);
    });

    await test.step('confirmar titular apaga la marca y no puedo jugar libera la plaza', async () => {
      await adminRest(
        `/rest/v1/alineaciones?partido_id=eq.${partidoId}&jugador_id=in.(${extras.join(',')})`,
        { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
      );
      const hueco = await page.request.patch(`/api/partidos/${partidoId}/alineaciones/${secundarioId}`, {
        data: { accion: 'promover_titular' },
      });
      expect(hueco.ok(), 'Con plaza libre el suplente pasa a titular').toBeTruthy();
      await cerrarSesion(page);

      await entrarJugador(page, cuentaJugadorPrincipal());
      const confirma = await page.request.put(`/api/partidos/${partidoId}/inscripcion`, { data: { estado: 'titular' } });
      expect(confirma.ok(), 'Confirmar titularidad responde OK').toBeTruthy();
      const aviso = await confirma.json() as { notificacion?: boolean };
      expect(aviso.notificacion, 'Confirmar no avisa de una baja').toBeFalsy();
      const confirmado = await leer(partidoId, principalId);
      expect(confirmado.estado, 'Sigue titular').toBe('titular');
      expect(confirmado.pendiente_confirmacion, 'La marca se apaga').toBe(false);
      await cerrarSesion(page);

      await entrarJugador(page, cuentaJugadorSecundario());
      const aSuplente = await page.request.put(`/api/partidos/${partidoId}/inscripcion`, { data: { estado: 'suplente' } });
      expect(aSuplente.ok(), 'Volver a suplente responde OK').toBeTruthy();
      const suplente = await leer(partidoId, secundarioId);
      expect(suplente.estado, 'Vuelve a suplente').toBe('suplente');
      expect(suplente.pendiente_confirmacion, 'La marca no sobrevive al cambio').toBe(false);
      expect(suplente.orden_llegada, 'Recupera orden de llegada').toEqual(expect.any(Number));
      await cerrarSesion(page);

      await entrarAdmin(page);
      const otraVez = await page.request.patch(`/api/partidos/${partidoId}/alineaciones/${secundarioId}`, {
        data: { accion: 'promover_titular' },
      });
      expect(otraVez.ok(), 'Se puede volver a proponer').toBeTruthy();
      await cerrarSesion(page);
      await entrarJugador(page, cuentaJugadorSecundario());
      const baja = await page.request.put(`/api/partidos/${partidoId}/inscripcion`, { data: { estado: 'baja' } });
      expect(baja.ok(), 'No puedo jugar responde OK').toBeTruthy();
      expect((await baja.json() as { notificacion?: boolean }).notificacion, 'La baja de titular avisa').toBe(true);
      const deBaja = await leer(partidoId, secundarioId);
      expect(deBaja.estado, 'Pasa a baja').toBe('baja');
      expect(deBaja.pendiente_confirmacion, 'La marca se apaga al darse de baja').toBe(false);
      expect(deBaja.baja_titular_en, 'Se abre la ventana del aviso de baja').toEqual(expect.any(String));
      expect(deBaja.orden_llegada, 'La baja no conserva orden de suplente').toBeNull();
    });
  } finally {
    await borrarFila('partidos', partidoId);
    await borrarJugadores(extras);
  }
});

test('en próximo partido el admin promueve y el jugador confirma desde el aviso', async ({ page }) => {
  test.setTimeout(180_000);
  let partidoId = 0;
  let principalId = 0;
  let relleno: number[] = [];

  try {
    await entrarJugador(page, cuentaJugadorPrincipal());
    principalId = await perfilId(page);
    await cerrarSesion(page);
    partidoId = await crearProximo(page);
    await insertar(partidoId, [{ jugador_id: principalId, estado: 'suplente' }]);

    await test.step('el admin ve A titular y el jugador queda marcado', async () => {
      await entrarAdmin(page);
      const proximo = new ProximoPartidoPage(page);
      await proximo.goto();
      await proximo.esperarSesion();
      await expect(proximo.ficha, 'La ficha es el partido de prueba').toHaveAttribute('data-partido-id', String(partidoId));
      await expect(proximo.promoverTitular(principalId), 'El suplente tiene el botón').toBeVisible();
      await proximo.promoverTitular(principalId).click();
      await expect(page.getByText(/pasado a titular \(a confirmar\)/), 'El toast confirma el pase').toBeVisible();
      await expect(proximo.marcaAConfirmar(principalId), 'La lista de titulares muestra A confirmar').toBeVisible();
      await expect(proximo.filaEn('lista-suplentes', principalId), 'Ya no está en suplentes').toHaveCount(0);
      await cerrarSesion(page);
    });

    await test.step('el jugador confirma y se quita la marca', async () => {
      await entrarJugador(page, cuentaJugadorPrincipal());
      const proximo = new ProximoPartidoPage(page);
      await proximo.goto();
      await proximo.esperarSesion();
      await expect(proximo.bannerConfirmarTitular, 'Ve el aviso para confirmar').toBeVisible();
      await expect(proximo.bannerConfirmarTitular, 'El texto explica el pase').toContainText('Has pasado de suplente a titular. Confirma si puedes jugar.');
      await proximo.buttonConfirmarTitular.click();
      await expect(page.getByText('Titular confirmado'), 'El toast confirma la titularidad').toBeVisible();
      await expect(proximo.bannerConfirmarTitular, 'El aviso desaparece').toHaveCount(0);
      await expect(proximo.marcaAConfirmar(principalId), 'La pill desaparece').toHaveCount(0);
      await expect(proximo.filaEn('lista-titulares', principalId), 'Sigue en titulares').toHaveCount(1);
    });

    await test.step('con 16 titulares el botón A titular queda desactivado', async () => {
      relleno = await crearJugadores(CUPO_TITULARES);
      const suplenteId = relleno[CUPO_TITULARES - 1];
      await insertar(partidoId, [
        ...relleno.slice(0, CUPO_TITULARES - 1).map((jugadorId) => ({
          jugador_id: jugadorId,
          estado: 'titular' as const,
        })),
        { jugador_id: suplenteId, estado: 'suplente' },
      ]);
      await cerrarSesion(page);
      await entrarAdmin(page);
      const proximo = new ProximoPartidoPage(page);
      await proximo.goto();
      await proximo.esperarSesion();
      await expect(proximo.ficha, 'Sigue el partido de prueba').toHaveAttribute('data-partido-id', String(partidoId));
      await expect(proximo.promoverTitular(suplenteId), 'Con el cupo lleno no se puede promover').toBeDisabled();
    });
  } finally {
    if (partidoId) await borrarFila('partidos', partidoId);
    await borrarJugadores(relleno);
  }
});

test('armar equipos avisa de los titulares pendientes sin bloquear el guardado', async ({ page }) => {
  test.setTimeout(120_000);
  const partido = await crearPartidoDePrueba(page);
  const { equipo1Id } = await equiposYTemporadaActual(page);
  const jugadores = await crearJugadores(2);

  try {
    await insertar(partido.id, [
      { jugador_id: jugadores[0], estado: 'titular', pendiente_confirmacion: true, equipo_id: equipo1Id },
      { jugador_id: jugadores[1], estado: 'suplente' },
    ]);
    await entrarAdmin(page);
    const armado = new ArmarEquiposPage(page);
    await armado.goto(partido.id);
    await armado.isReady();
    await expect(armado.avisoPendientes, 'Avisa de un titular pendiente').toHaveText('1 titular pendiente de confirmar');
    await expect(armado.buttonConfirm, 'El aviso no impide guardar').toBeEnabled();
  } finally {
    await borrarFila('partidos', partido.id);
    await borrarJugadores(jugadores);
  }
});

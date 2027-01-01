import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { encabezadoInscripcion, inscripcionAbiertaEn, pillProximoPartido, resumenInscripcionPartido, rotuloProximoPartido } from '@/lib/inscripcionPartido';
import { adminRest } from './helpers/adminRest';
import { cuentaJugadorPrincipal, cuentaJugadorSecundario, type CuentaPrueba } from './helpers/cuentasJugador';
import { esperarSesionAsentada } from './helpers/esperarSesionAsentada';
import { borrarFila, equiposYTemporadaActual, headersAdmin } from './helpers/partidoDePrueba';
import { AccesoJugadoresPage, AdministracionPage, InscripcionPartidoPage } from './pageobjects';

const principal = cuentaJugadorPrincipal();
const secundario = cuentaJugadorSecundario();

type PartidoCreado = { id: number; fecha: string };

function diaSiguiente(dia: string): string {
  const [year, month, day] = dia.split('-').map(Number);
  const fecha = new Date(Date.UTC(year, month - 1, day));
  fecha.setUTCDate(fecha.getUTCDate() + 1);
  return fecha.toISOString().slice(0, 10);
}

function conSegundos(dia: string, hora: string, semilla: number): string {
  const segundo = String(Math.abs(semilla) % 60).padStart(2, '0');
  return `${dia}T${hora}:${segundo}`;
}

async function crearPartido(page: Page, fecha: string): Promise<PartidoCreado> {
  const { equipo1Id, equipo2Id, temporada } = await equiposYTemporadaActual(page);
  const dia = fecha.slice(0, 10);
  expect(dia >= temporada.fecha_inicio, 'El partido de prueba cae dentro de la temporada').toBeTruthy();
  expect(temporada.fecha_fin == null || dia <= temporada.fecha_fin, 'El partido de prueba no pasa del fin de temporada').toBeTruthy();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  let ultimo = '';
  for (let intento = 0; intento < 12; intento += 1) {
    const candidata = intento === 0 ? fecha : conSegundos(dia, fecha.slice(11, 16), Date.now() + intento * 7);
    const res = await fetch(`${url}/rest/v1/partidos`, {
      method: 'POST',
      headers: await headersAdmin(),
      body: JSON.stringify({
        fecha: candidata,
        temporada_id: temporada.id,
        grupo_id: temporada.grupo_id,
        equipo1_id: equipo1Id,
        equipo2_id: equipo2Id,
      }),
    });
    const body = await res.text();
    if (res.status === 409 || body.includes('23505')) {
      ultimo = body;
      continue;
    }
    expect(res.ok, `El partido de prueba debe crearse (${res.status})`).toBeTruthy();
    const [partido] = JSON.parse(body) as { id: number }[];
    return { id: partido.id, fecha: candidata };
  }
  throw new Error(`No hubo una hora libre para el partido (${ultimo.slice(0, 180)})`);
}

async function fechaAbierta(page: Page): Promise<string> {
  const { temporada } = await equiposYTemporadaActual(page);
  const hoy = nowInLeagueTimezone().slice(0, 10);
  const dia = diaSiguiente(hoy);
  expect(temporada.fecha_fin == null || dia <= temporada.fecha_fin, 'La temporada tiene un día posterior a hoy').toBeTruthy();
  return conSegundos(dia, '19:00', Date.now());
}

function sumarSegundos(iso: string, segundos: number): string {
  const completo = iso.includes('T') ? iso : `${iso}T00:00:00`;
  const [dia, hora] = completo.split('T');
  const [anio, mes, diaNum] = dia.split('-').map(Number);
  const [hh, mm, ss] = hora.split(':').map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, diaNum, hh || 0, mm || 0, (ss || 0) + segundos));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${fecha.getUTCFullYear()}-${pad(fecha.getUTCMonth() + 1)}-${pad(fecha.getUTCDate())}T${pad(fecha.getUTCHours())}:${pad(fecha.getUTCMinutes())}:${pad(fecha.getUTCSeconds())}`;
}

function fechaMasCercana(ahora: string, cota: string | null): string {
  const conMargen = sumarSegundos(ahora, 30 * 60);
  if (!cota || conMargen < cota) return conMargen;
  const corto = sumarSegundos(ahora, 60);
  if (corto < cota) return corto;
  return sumarSegundos(ahora, 1);
}

function fechaDeHoy(): string {
  const hoy = nowInLeagueTimezone().slice(0, 10);
  return conSegundos(hoy, '12:00', Date.now());
}

async function entrarJugador(page: Page, cuenta: CuentaPrueba) {
  const acceso = new AccesoJugadoresPage(page);
  await acceso.goto();
  await acceso.entrar(cuenta.email, cuenta.password);
  await page.waitForURL((url) => url.pathname !== '/acceso-jugadores', { waitUntil: 'domcontentloaded' });
  await esperarSesionAsentada(page);
}

async function crearJugadores(cantidad: number): Promise<number[]> {
  const base = Date.now() % 100000;
  const response = await adminRest('/rest/v1/jugadores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(Array.from({ length: cantidad }, (_, indice) => ({
      nombre: `Cupo ${base}-${indice}`,
      dorsal: 200 + ((base + indice) % 700),
    }))),
  });
  expect(response.ok, `Los jugadores de cupo deben crearse (${response.status})`).toBeTruthy();
  const filas = await response.json() as { id: number }[];
  return filas.map((fila) => fila.id);
}

async function borrarJugadores(ids: number[]) {
  if (ids.length === 0) return;
  const response = await adminRest(`/rest/v1/jugadores?id=in.(${ids.join(',')})`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  });
  expect(response.ok, `Los jugadores de cupo deben borrarse (${response.status})`).toBeTruthy();
}

async function apuntarTitulares(partidoId: number, jugadorIds: number[]) {
  const response = await adminRest('/rest/v1/alineaciones', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(jugadorIds.map((jugadorId) => ({
      partido_id: partidoId,
      jugador_id: jugadorId,
      estado: 'titular',
    }))),
  });
  expect(response.ok, `Los titulares de prueba deben crearse (${response.status})`).toBeTruthy();
}

async function perfilDe(page: Page): Promise<{ id: number; nombre: string }> {
  const response = await page.request.get('/api/perfil');
  expect(response.ok(), 'El perfil de la sesión responde').toBeTruthy();
  const body = await response.json() as { data: { id: number; nombre: string } };
  return body.data;
}

function tokenDePagina(cookies: { name: string; value: string }[]): string | null {
  const partes = cookies
    .filter((cookie) => cookie.name.includes('-auth-token'))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (partes.length === 0) return null;
  const raw = partes.map((cookie) => cookie.value).join('');
  const encoded = raw.startsWith('base64-') ? raw.slice('base64-'.length) : raw;
  const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as { access_token?: string };
  return parsed.access_token ?? null;
}

async function tokenDeCuenta(cuenta: CuentaPrueba): Promise<string> {
  const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(cuenta),
  });
  expect(response.ok, 'La cuenta de prueba abre sesión').toBeTruthy();
  const body = await response.json() as { access_token?: string };
  if (!body.access_token) throw new Error('La sesión de prueba no trajo access token');
  return body.access_token;
}

function sujeto(token: string): { sub: string; admin: boolean } {
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as {
    sub?: string;
    app_metadata?: { role?: string };
  };
  return { sub: payload.sub ?? '', admin: payload.app_metadata?.role === 'admin' };
}

async function suscribir(cuenta: CuentaPrueba, endpoint: string): Promise<string> {
  const token = await tokenDeCuenta(cuenta);
  const { sub, admin } = sujeto(token);
  const ficha = await adminRest(`/rest/v1/jugadores?select=id,es_admin&user_id=eq.${sub}`);
  expect(ficha.ok, 'Se puede leer la ficha de la cuenta').toBeTruthy();
  const filas = await ficha.json() as { id: number; es_admin?: boolean }[];
  const jugadorId = filas[0]?.id ?? null;
  // is_admin() mira el grupo, no solo el claim del JWT. La política exige que coincidan.
  const esAdmin = admin || filas[0]?.es_admin === true;
  const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/push_subscriptions`, {
    method: 'POST',
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      user_id: sub,
      jugador_id: esAdmin && jugadorId === null ? null : jugadorId,
      endpoint,
      p256dh: 'clavep256depurueba',
      auth: 'claveauthdeprueba',
      es_admin: esAdmin,
    }),
  });
  expect(response.ok, `La suscripción de prueba se guarda (${response.status})`).toBeTruthy();
  return token;
}

async function borrarSuscripcion(token: string, endpoint: string) {
  await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
    {
      method: 'DELETE',
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        Authorization: `Bearer ${token}`,
        Prefer: 'return=minimal',
      },
    },
  );
}

async function suscripcionesBaja(page: Page, partidoId: number): Promise<{ endpoint: string; user_id: string }[]> {
  const tokenJugador = tokenDePagina(await page.context().cookies());
  expect(tokenJugador, 'La página tiene la sesión del jugador').toBeTruthy();
  const rechazo = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/listar_push_suscripciones_baja`, {
    method: 'POST',
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      Authorization: `Bearer ${tokenJugador}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_partido_id: partidoId, p_user_id: sujeto(tokenJugador!).sub }),
  });
  expect(rechazo.status, 'El JWT del jugador no ejecuta la RPC de baja').toBeGreaterThanOrEqual(400);

  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  expect(service, 'El test local tiene la service role para leer destinatarios').toBeTruthy();
  const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/listar_push_suscripciones_baja`, {
    method: 'POST',
    headers: {
      apikey: service!,
      Authorization: `Bearer ${service}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_partido_id: partidoId, p_user_id: sujeto(tokenJugador!).sub }),
  });
  expect(response.ok, `La RPC de baja responde al servidor (${response.status})`).toBeTruthy();
  const filas = await response.json() as { endpoint?: string; user_id?: string }[];
  return filas.map((fila) => ({ endpoint: fila.endpoint ?? '', user_id: fila.user_id ?? '' }));
}

test('la inscripción se cierra el día del partido en Europe/Madrid', () => {
  expect(rotuloProximoPartido('Temporada 26/27'), 'La primera línea usa el nombre que venga de la base').toBe('Próximo partido · Temporada 26/27');
  expect(rotuloProximoPartido('  Temporada Actual  '), 'El nombre se recorta').toBe('Próximo partido · Temporada Actual');
  expect(rotuloProximoPartido('   '), 'Sin nombre queda solo el rótulo').toBe('Próximo partido');
  expect(rotuloProximoPartido(null), 'Sin temporada queda solo el rótulo').toBe('Próximo partido');

  const ahora = new Date('2026-12-02T12:00:00Z');
  const viernes = encabezadoInscripcion('2026-12-04T21:30:00', ahora);
  expect(viernes?.cuando, 'El encabezado capitaliza el día y omite el año en curso').toBe('Viernes 4 de diciembre · 21:30');
  expect(viernes?.etiqueta, 'La píldora abierta nombra el día del partido').toBe('Inscripción abierta · Cierra el viernes');
  expect(viernes?.cuando, 'La hora no lleva hrs.').not.toContain('hrs.');
  const otroAnio = encabezadoInscripcion('2027-01-08T19:00:00', ahora);
  expect(otroAnio?.cuando, 'Un partido de otro año incluye el año').toBe('Viernes 8 de enero de 2027 · 19:00');
  const cerrado = encabezadoInscripcion('2026-12-02T21:30:00', ahora);
  expect(cerrado?.etiqueta, 'El día del partido la píldora solo dice que está cerrada').toBe('Inscripción cerrada');

  expect(
    pillProximoPartido({ fecha: '2026-12-04T21:30:00', titulares: 14, miEstado: 'titular', ahora }),
    'El estado propio de titular va con el cupo',
  ).toEqual({ texto: 'Titular · 14/16', tono: 'titular', marca: 'check' });
  expect(
    pillProximoPartido({ fecha: '2026-12-04T21:30:00', titulares: 16, miEstado: 'suplente', ahora }),
    'Suplente se muestra aunque el cupo de titulares esté lleno',
  ).toEqual({ texto: 'Suplente · 16/16', tono: 'suplente', marca: null });
  expect(
    pillProximoPartido({ fecha: '2026-12-04T21:30:00', titulares: 14, miEstado: 'baja', ahora }),
    'La baja propia tiene prioridad sobre el estado general',
  ).toEqual({ texto: 'Baja · 14/16', tono: 'baja', marca: null });
  expect(
    pillProximoPartido({ fecha: '2026-12-04T21:30:00', titulares: 12, miEstado: null, ahora }),
    'Sin estado propio se anuncia la inscripción abierta y el cupo',
  ).toEqual({ texto: 'Inscripción abierta · 12/16', tono: 'abierta', marca: 'punto' });
  expect(
    pillProximoPartido({ fecha: '2026-12-04T21:30:00', titulares: 16, miEstado: null, ahora }),
    'Con el cupo lleno y sin estado propio queda la lista de espera',
  ).toEqual({ texto: 'Completo · Lista de espera', tono: 'completo', marca: 'punto' });
  expect(
    pillProximoPartido({ fecha: '2026-12-02T21:30:00', titulares: 14, miEstado: null, ahora }),
    'El día del partido, sin estado propio, la inscripción está cerrada',
  ).toEqual({ texto: 'Inscripción cerrada', tono: 'cerrada', marca: null });
  expect(
    resumenInscripcionPartido([
      { estado: 'titular', jugadorId: 1 },
      { estado: null, jugadorId: 2 },
      { estado: 'suplente', jugadorId: 3 },
      { estado: 'baja', jugadorId: 4 },
    ], 3),
    'Cuenta titulares y recupera el estado del jugador, tratando un estado vacío como titular',
  ).toEqual({ titulares: 2, miEstado: 'suplente' });

  expect(
    inscripcionAbiertaEn('2026-06-15T19:00:00', '2026-06-14T23:30:00'),
    'El día anterior a las 23:30 el partido sigue abierto',
  ).toBeTruthy();
  expect(
    inscripcionAbiertaEn('2026-06-15T19:00:00', '2026-06-15T00:00:01'),
    'Desde las 00:00 del día del partido ya no se admiten cambios',
  ).toBeFalsy();
  expect(
    inscripcionAbiertaEn('2026-06-15T00:15:00', '2026-06-15T18:00:00'),
    'Una hora temprana del mismo día no vuelve a abrir la inscripción',
  ).toBeFalsy();
});

test('el jugador se apunta, confirma la baja de titular y el push no incluye al emisor', async ({ page }) => {
  const inscripcion = new InscripcionPartidoPage(page);
  await entrarJugador(page, principal);
  const partido = await crearPartido(page, await fechaAbierta(page));
  const sufijo = `${partido.id}-${Date.now()}`;
  const endpointEmisor = `https://fcm.googleapis.com/fcm/send/emisor-${sufijo}`;
  const endpointCompanero = `https://fcm.googleapis.com/fcm/send/companero-${sufijo}`;
  const endpointAdmin = `https://fcm.googleapis.com/fcm/send/admin-${sufijo}`;
  let tokenEmisor = '';
  let tokenCompanero = '';
  let tokenAdmin = '';

  try {
    tokenEmisor = await suscribir(principal, endpointEmisor);
    tokenCompanero = await suscribir(secundario, endpointCompanero);
    tokenAdmin = await suscribir(
      { email: process.env.TEST_USER_EMAIL!, password: process.env.TEST_USER_PASSWORD! },
      endpointAdmin,
    );
    const identidadCompanero = sujeto(tokenCompanero);
    const fichaCompanero = await adminRest(`/rest/v1/jugadores?select=nombre&user_id=eq.${identidadCompanero.sub}`);
    expect(fichaCompanero.ok, 'Se puede leer el nombre del compañero').toBeTruthy();
    const [datosCompanero] = await fichaCompanero.json() as { nombre: string }[];
    expect(datosCompanero?.nombre, 'El compañero tiene ficha').toBeTruthy();
    const altaCompanero = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/registrar_inscripcion_partido`, {
      method: 'POST',
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        Authorization: `Bearer ${tokenCompanero}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_partido_id: partido.id, p_estado: 'suplente' }),
    });
    const cuerpoCompanero = await altaCompanero.json() as { ok?: boolean };
    expect(altaCompanero.ok && cuerpoCompanero.ok, 'El compañero se apunta antes, como suplente').toBeTruthy();

    const yo = await perfilDe(page);
    await inscripcion.gotoDetalle(partido.id);

    await test.step('la cabecera anuncia que la inscripción está abierta', async () => {
      const encabezado = encabezadoInscripcion(partido.fecha);
      const ficha = await page.request.get(`/api/partidos/${partido.id}/alineaciones`);
      const temporada = ((await ficha.json()) as { data?: { partido?: { temporada?: { nombre?: string } } } }).data?.partido?.temporada?.nombre;
      await expect(page.getByTestId('encabezado-kicker'), 'La primera línea lleva el nombre real de la temporada').toHaveText(rotuloProximoPartido(temporada));
      await expect(inscripcion.etiqueta, 'El partido de mañana está abierto').toHaveText(encabezado!.etiqueta);
      await expect(page.getByTestId('inscripcionFecha'), 'La fecha protagonista no lleva el año en curso ni hrs.').toHaveText(encabezado!.cuando);
      const caja = await inscripcion.titular.boundingBox();
      expect(caja!.height, 'Cada opción mide al menos 48 px').toBeGreaterThanOrEqual(47.5);
    });

    await test.step('apuntarse como suplente no pide confirmación ni envía push', async () => {
      const respuesta = page.waitForResponse((item) => item.url().includes('/inscripcion') && item.request().method() === 'PUT');
      await inscripcion.suplente.click();
      const cuerpo = await (await respuesta).json() as { notificacion?: boolean; estado?: string };
      expect(cuerpo.notificacion, 'Pasar a suplente no avisa').toBeFalsy();
      expect(cuerpo.estado, 'El estado guardado es suplente').toBe('suplente');
      await expect(page.getByText('Apuntado como suplente'), 'Un toast confirma el suplente').toBeVisible();
      const filas = inscripcion.listaSuplentes.getByTestId('fila-inscripcion');
      await expect(filas, 'Hay dos suplentes').toHaveCount(2);
      await expect(filas.nth(0).getByTestId('orden-suplente'), 'Quien llegó antes es el número 1').toHaveText('1');
      await expect(filas.nth(0), 'El número 1 es quien se apuntó antes').toContainText(datosCompanero.nombre);
      const fila = inscripcion.filaPropia(inscripcion.listaSuplentes);
      await expect(fila.getByTestId('orden-suplente'), 'Quien llega después es el número 2').toHaveText('2');
      await expect(fila, 'La fila marca al jugador de la sesión').toContainText('Tú');
      await expect(fila, 'La fila usa el nombre de la ficha, no un nombre fijo').toContainText(yo.nombre);
    });

    await test.step('de suplente a baja no hay confirmación ni notificación', async () => {
      const respuesta = page.waitForResponse((item) => item.url().includes('/inscripcion') && item.request().method() === 'PUT');
      await inscripcion.baja.click();
      await expect(inscripcion.panelBaja, 'La baja de un suplente no pide confirmación').toBeHidden();
      const cuerpo = await (await respuesta).json() as { notificacion?: boolean };
      expect(cuerpo.notificacion, 'La baja de un suplente no avisa').toBeFalsy();
      const destinatarios = await suscripcionesBaja(page, partido.id);
      expect(destinatarios, 'Sin transición desde titular la RPC no devuelve suscripciones').toEqual([]);
      await expect(inscripcion.verBajas, 'Las bajas siguen plegadas').toHaveAttribute('aria-expanded', 'false');
      await inscripcion.verBajas.click();
      await expect(inscripcion.filaPropia(inscripcion.listaBajas), 'La baja propia aparece al desplegar').toBeVisible();
    });

    await test.step('volver a titular y cancelar la baja mantiene la plaza', async () => {
      const alta = page.waitForResponse((item) => item.url().includes('/inscripcion') && item.request().method() === 'PUT');
      await inscripcion.titular.click();
      expect((await (await alta).json() as { notificacion?: boolean }).notificacion, 'Apuntarse como titular no avisa').toBeFalsy();
      await expect(inscripcion.filaPropia(inscripcion.listaTitulares), 'Pasa a la lista de titulares').toBeVisible();
      await inscripcion.baja.click();
      await expect(inscripcion.panelBaja, 'Titular a baja pide confirmación').toBeVisible();
      await expect(inscripcion.panelBaja, 'Explica el aviso al resto').toContainText('notificación push');
      await inscripcion.seguirTitular.click();
      await expect(inscripcion.panelBaja, 'Seguir como titular cierra el panel').toBeHidden();
      await expect(inscripcion.titular, 'Sigue marcado como titular').toHaveAttribute('aria-checked', 'true');
    });

    await test.step('confirmar la baja avisa a los demás y deja fuera al emisor', async () => {
      await inscripcion.baja.click();
      const respuesta = page.waitForResponse((item) => item.url().includes('/inscripcion') && item.request().method() === 'PUT');
      // Sonner quita el toast a los 4 s. Hay que esperarlo desde el clic,
      // no después de la RPC de destinatarios.
      const toast = expect(page.getByText('Te has dado de baja'), 'El toast confirma la baja').toBeVisible();
      await inscripcion.confirmarBaja.click();
      const cuerpo = await (await respuesta).json() as { notificacion?: boolean; destinatarios?: number; estado?: string };
      expect(cuerpo.estado, 'El estado queda en baja').toBe('baja');
      expect(cuerpo.notificacion, 'Solo esta transición dispara el push').toBeTruthy();
      await toast;
      const destinatarios = await suscripcionesBaja(page, partido.id);
      const endpoints = destinatarios.map((fila) => fila.endpoint);
      expect(endpoints, 'El compañero con push recibe el aviso').toContain(endpointCompanero);
      expect(endpoints, 'El admin con push recibe el aviso').toContain(endpointAdmin);
      expect(endpoints, 'Quien se da de baja no está entre los destinatarios').not.toContain(endpointEmisor);
      expect(cuerpo.destinatarios, 'El API cuenta los mismos destinatarios que la RPC').toBe(endpoints.length);
    });
  } finally {
    if (tokenEmisor) await borrarSuscripcion(tokenEmisor, endpointEmisor);
    if (tokenCompanero) await borrarSuscripcion(tokenCompanero, endpointCompanero);
    if (tokenAdmin) await borrarSuscripcion(tokenAdmin, endpointAdmin);
    await borrarFila('partidos', partido.id);
  }
});

test('con 16 titulares no se puede elegir titular y la última plaza en carrera responde 409', async ({ page, browser }) => {
  const inscripcion = new InscripcionPartidoPage(page);
  const partido = await crearPartido(page, await fechaAbierta(page));
  const jugadores = await crearJugadores(16);
  let extra: BrowserContext | null = null;

  try {
    await test.step('el cupo lleno desactiva titular y deja suplente', async () => {
      await apuntarTitulares(partido.id, jugadores);
      await entrarJugador(page, principal);
      await inscripcion.gotoDetalle(partido.id);
      await expect(inscripcion.resumenTitulares, 'El resumen muestra 16/16').toHaveText('Titulares 16/16');
      await expect(inscripcion.barra, 'La barra marca el cupo completo').toHaveAttribute('aria-valuenow', '16');
      await expect(inscripcion.titular, 'Titular queda desactivado').toHaveAttribute('aria-disabled', 'true');
      await expect(inscripcion.titular, 'La opción muestra Completo').toContainText('Completo');
      await expect(inscripcion.notaCupo, 'La nota ofrece el suplente').toHaveText('Las 16 plazas de titular están cubiertas. Puedes apuntarte como suplente');
      let llamadas = 0;
      const oir = (request: { method: () => string; url: () => string }) => {
        if (request.method() === 'PUT' && request.url().includes('/inscripcion')) llamadas += 1;
      };
      page.on('request', oir);
      await inscripcion.titular.click({ force: true });
      page.off('request', oir);
      expect(llamadas, 'Pulsar titular completo no llama al servidor').toBe(0);
      await inscripcion.suplente.click();
      await expect(inscripcion.filaPropia(inscripcion.listaSuplentes), 'Sí puede apuntarse como suplente').toBeVisible();
    });

    await test.step('si otro jugador cubre la última plaza, el aviso ofrece suplente', async () => {
      await borrarFila('partidos', partido.id);
      const abierto = await crearPartido(page, await fechaAbierta(page));
      partido.id = abierto.id;
      await apuntarTitulares(partido.id, jugadores.slice(0, 15));
      await inscripcion.gotoDetalle(partido.id);
      await expect(inscripcion.resumenTitulares, 'Queda una plaza').toHaveText('Titulares 15/16');
      await expect(inscripcion.titular, 'Con una plaza libre titular está activo').not.toHaveAttribute('aria-disabled', 'true');

      extra = await browser.newContext();
      const paginaCompanero = await extra.newPage();
      await entrarJugador(paginaCompanero, secundario);
      const toma = await paginaCompanero.request.put(`/api/partidos/${partido.id}/inscripcion`, { data: { estado: 'titular' } });
      expect(toma.ok(), 'El segundo jugador ocupa la última plaza').toBeTruthy();

      const respuesta = page.waitForResponse((item) => item.url().includes('/inscripcion') && item.request().method() === 'PUT');
      await inscripcion.titular.click();
      const conflicto = await respuesta;
      expect(conflicto.status(), 'La plaza que ya no existe responde 409').toBe(409);
      expect((await conflicto.json() as { code?: string }).code, 'El código distingue el cupo').toBe('cupo_titulares');
      await expect(inscripcion.avisoPlaza, 'El bloque explica que se cubrió la última plaza').toContainText('Se acaba de cubrir la última plaza de titular');
      await inscripcion.apuntarmeSuplente.click();
      await expect(inscripcion.filaPropia(inscripcion.listaSuplentes), 'Puede quedarse como suplente').toBeVisible();
    });

    await test.step('dos altas a la vez no superan las 16 plazas', async () => {
      await borrarFila('partidos', partido.id);
      const carrera = await crearPartido(page, await fechaAbierta(page));
      partido.id = carrera.id;
      await apuntarTitulares(partido.id, jugadores.slice(0, 15));
      if (!extra) {
        extra = await browser.newContext();
      }
      const paginaCompanero = extra.pages()[0] ?? await extra.newPage();
      if (paginaCompanero.url() === 'about:blank') await entrarJugador(paginaCompanero, secundario);
      const [primera, segunda] = await Promise.all([
        page.request.put(`/api/partidos/${partido.id}/inscripcion`, { data: { estado: 'titular' } }),
        paginaCompanero.request.put(`/api/partidos/${partido.id}/inscripcion`, { data: { estado: 'titular' } }),
      ]);
      const estados = [primera.status(), segunda.status()].sort((a, b) => a - b);
      expect(estados, 'Una alta entra y la otra choca').toEqual([200, 409]);
      const perdedor = primera.status() === 409 ? primera : segunda;
      expect((await perdedor.json() as { code?: string }).code, 'El conflicto es el cupo de titulares').toBe('cupo_titulares');
      const lectura = await page.request.get(`/api/partidos/${partido.id}/alineaciones`);
      const cuerpo = await lectura.json() as { data: { alineaciones: { estado?: string }[] } };
      const titulares = cuerpo.data.alineaciones.filter((fila) => (fila.estado ?? 'titular') === 'titular');
      expect(titulares, 'No hay más de 16 titulares').toHaveLength(16);
    });
  } finally {
    await extra?.close();
    await borrarFila('partidos', partido.id);
    await borrarJugadores(jugadores);
  }
});

test('el día del partido la inscripción es de solo lectura', async ({ page }) => {
  const inscripcion = new InscripcionPartidoPage(page);
  const partido = await crearPartido(page, fechaDeHoy());

  try {
    await entrarJugador(page, principal);
    await inscripcion.gotoDetalle(partido.id);
    await test.step('la cabecera cierra los cambios y no hay selector', async () => {
      await expect(inscripcion.etiqueta, 'El mismo día la inscripción está cerrada').toHaveText('Inscripción cerrada');
      await expect(inscripcion.soloLectura, 'El estado se muestra sin poder editarlo').toBeVisible();
      await expect(inscripcion.soloLectura, 'Quien no se apuntó ve el estado final vacío').toContainText('No llegaste a apuntarte');
      await expect(inscripcion.tuEstado, 'No hay selector con el partido cerrado').toHaveCount(0);
    });
    await test.step('el servidor rechaza el cambio', async () => {
      const respuesta = await page.request.put(`/api/partidos/${partido.id}/inscripcion`, { data: { estado: 'titular' } });
      expect(respuesta.status(), 'El día del partido responde 403').toBe(403);
      expect((await respuesta.json() as { code?: string }).code, 'El código es inscripción cerrada').toBe('inscripcion_cerrada');
    });
  } finally {
    await borrarFila('partidos', partido.id);
  }
});

test('sin sesión se ofrece entrar y el admin sin ficha solo ve cupo y listas', async ({ page }) => {
  const inscripcion = new InscripcionPartidoPage(page);
  const partido = await crearPartido(page, await fechaAbierta(page));

  try {
    await test.step('sin sesión el enlace recuerda el partido', async () => {
      await inscripcion.gotoDetalle(partido.id);
      await expect(inscripcion.entrar, 'Hay un acceso discreto').toBeVisible();
      const href = await inscripcion.entrar.getAttribute('href');
      expect(href, 'El botón lleva al acceso de jugadores').toContain('/acceso-jugadores?next=');
      const next = new URL(href ?? '', 'http://localhost').searchParams.get('next');
      expect(next, 'El acceso recuerda este partido').toBe(`/partidoDetalle/${partido.id}`);
      await expect(inscripcion.tuEstado, 'Sin sesión no hay selector').toHaveCount(0);
      await expect(inscripcion.resumenTitulares, 'El cupo se ve igual').toBeVisible();
    });

    await test.step('el mismo bloque está en el próximo partido', async () => {
      await entrarJugador(page, principal);
      const listado = await page.request.get('/api/partidos');
      expect(listado.ok(), 'El listado de partidos responde').toBeTruthy();
      const ahora = nowInLeagueTimezone();
      const futuros = ((await listado.json()).data as { fecha: string; equipo1_goles: number | null; equipo2_goles: number | null }[])
        .filter((item) => item.fecha > ahora && (item.equipo1_goles == null || item.equipo2_goles == null))
        .map((item) => item.fecha)
        .sort();
      const manana = `${diaSiguiente(ahora.slice(0, 10))}T00:01:00`;
      const fecha = !futuros[0] || manana < futuros[0] ? manana : fechaMasCercana(ahora, futuros[0]);
      const cercano = await crearPartido(page, fecha);
      try {
        await page.goto('/proximoPartido');
        await inscripcion.listo();
        await expect(page.getByTestId('proximo-partido-ficha'), 'Se abre el partido futuro más cercano').toHaveAttribute('data-partido-id', String(cercano.id));
        await expect(page.getByTestId('proximoPartidoHora'), 'La hora es la de ese partido').toContainText(cercano.fecha.slice(11, 16));
        await expect(inscripcion.tuEstado, 'En el próximo partido también se elige el estado').toBeVisible();
        await inscripcion.suplente.click();
        await expect(inscripcion.filaPropia(inscripcion.listaSuplentes), 'El suplente queda en la lista del próximo partido').toBeVisible();
      } finally {
        await borrarFila('partidos', cercano.id);
      }
    });

    await test.step('un admin sin ficha no tiene selector', async () => {
      const admin = new AdministracionPage(page);
      await page.goto('/login');
      await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
      await page.waitForURL('**/administracion');
      const perfil = await page.request.get('/api/perfil');
      expect(perfil.status(), 'El admin de prueba no tiene ficha').toBe(404);
      await inscripcion.gotoDetalle(partido.id);
      await expect(inscripcion.tuEstado, 'Sin ficha no elige estado').toHaveCount(0);
      await expect(inscripcion.entrar, 'Ya tiene sesión, no se le pide entrar').toHaveCount(0);
      await expect(inscripcion.resumenTitulares, 'Sigue viendo el cupo').toBeVisible();
      await expect(inscripcion.listaTitulares, 'Y la lista de titulares').toBeVisible();
      await expect(page.getByTestId('sin-bajas'), 'Sin bajas se muestra una línea y no un bloque vacío').toHaveText('No hay bajas');
      await expect(inscripcion.verBajas, 'Sin bajas no hay acordeón desplegable').toHaveCount(0);
      await expect(inscripcion.listaBajas, 'No queda una lista de bajas vacía').toHaveCount(0);
    });
  } finally {
    await borrarFila('partidos', partido.id);
  }
});

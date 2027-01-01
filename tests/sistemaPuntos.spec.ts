import { expect, test, type Page } from '@playwright/test';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { cuentaJugadorPrincipal, cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import { aplicarSesion } from './helpers/sesionNavegador';
import { fillControlado } from './helpers/fillControlado';
import { irA } from './helpers/irA';

const CAMISETAS = [
  { nombre: 'Negro', color: '#18181B' },
  { nombre: 'Blanco', color: '#FFFFFF' },
];

function fechaPasada(): string {
  const hoy = nowInLeagueTimezone().slice(0, 10);
  const [anio, mes, dia] = hoy.split('-').map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  fecha.setUTCDate(fecha.getUTCDate() - 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  const minuto = Date.now() % 60;
  return `${fecha.getUTCFullYear()}-${pad(fecha.getUTCMonth() + 1)}-${pad(fecha.getUTCDate())}T18:${pad(minuto)}:00`;
}

async function crearGrupoPorApi(page: Page, nombre: string, puntos?: { victoria: number; empate: number; derrota: number }) {
  const alta = await page.request.post('/api/grupos', {
    data: {
      nombre,
      cupo_titulares: 16,
      camisetas: CAMISETAS,
      dia_semana: 'martes',
      hora_habitual: '21:30',
      ...(puntos
        ? {
          puntos_victoria: puntos.victoria,
          puntos_empate: puntos.empate,
          puntos_derrota: puntos.derrota,
        }
        : {}),
    },
  });
  expect(alta.ok(), 'Se crea el grupo de la prueba').toBeTruthy();
  const creado = await alta.json() as { slug?: string; invitacion?: string };
  expect(creado.slug, 'El grupo nuevo tiene slug').toBeTruthy();
  return { slug: creado.slug!, invitacion: creado.invitacion ?? '' };
}

async function completarAsistente(page: Page, nombre: string) {
  await irA(page, '/crear-grupo');
  await expect(page.getByTestId('paginaCrearGrupo'), 'El asistente está montado').toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('tituloCrearGrupo'), 'Abre el asistente').toBeVisible({ timeout: 20000 });
  const nombreGrupo = page.getByTestId('nombreGrupo');
  await expect(async () => {
    await nombreGrupo.click();
    await nombreGrupo.fill('');
    await nombreGrupo.pressSequentially(nombre);
    await expect(page.getByTestId('slugGrupoPreview'), 'El identificador sale del nombre escrito').not.toHaveText('Identificador: grupo');
  }, 'El nombre del grupo tiene que llegar al estado del asistente').toPass({ timeout: 15000 });
  await expect(page.getByTestId('botonPasoSiguiente'), 'Siguiente se habilita con el nombre').toBeEnabled();
  await page.getByTestId('botonPasoSiguiente').click();
  await expect(page.getByTestId('diaGrupo'), 'Pide el día habitual').toBeVisible();
  await page.getByTestId('botonPasoSiguiente').click();
  await expect(page.getByTestId('pasoPuntosCrearGrupo'), 'Pide cómo se puntúa').toBeVisible();
}

test('el asistente crea un grupo con el preset Futbolegas 3·2·1', { tag: '@smoke' }, async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  await aplicarSesion(page, admin.email, admin.password);
  const nombre = `Puntos ${Date.now().toString(36)}`;

  await test.step('el preset por defecto viene marcado', async () => {
    await completarAsistente(page, nombre);
    await expect(page.getByTestId('presetPuntos-futbolegas'), 'Futbolegas queda preseleccionado').toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('presetPuntos-clasico'), 'También ofrece el clásico').toBeVisible();
    await expect(page.getByTestId('presetPuntos-personalizado'), 'También ofrece personalizado').toBeVisible();
    await expect(page.getByTestId('notaPuntosCrearGrupo'), 'Avisa que se puede cambiar luego').toBeVisible();
    await expect(page.getByTestId('presetPuntos-premia'), 'No ofrece el preset 5·2·1').toHaveCount(0);
  });

  await test.step('el grupo nace con 3, 2 y 1', async () => {
    await page.getByTestId('botonPasoSiguiente').click();
    await expect(page.getByTestId('controlModoCamisetas'), 'Llega a las camisetas').toBeVisible();
    await page.getByTestId('botonCrearGrupo').click();
    await expect(page.getByTestId('tituloGrupoCreado'), 'Confirma el alta').toBeVisible({ timeout: 20000 });
    await page.getByTestId('botonIrAlGrupo').click();
    await expect(page, 'Entra al grupo creado').toHaveURL(/\/g\/[^/]+/, { timeout: 20000 });
    const slug = new URL(page.url()).pathname.split('/')[2];
    const puntos = await page.request.get('/api/grupos/sistema-puntos');
    expect(puntos.ok(), 'Lee el sistema del grupo creado').toBeTruthy();
    const cuerpo = await puntos.json() as { puntos_victoria: number; puntos_empate: number; puntos_derrota: number; puntos_aviso_at: string | null };
    expect(cuerpo.puntos_victoria, 'Victoria por defecto').toBe(3);
    expect(cuerpo.puntos_empate, 'Empate por defecto').toBe(2);
    expect(cuerpo.puntos_derrota, 'Derrota por defecto').toBe(1);
    expect(cuerpo.puntos_aviso_at, 'Un grupo nuevo no dispara el aviso').toBeNull();
    await irA(page, `/g/${slug}/clasificacion`);
    await expect(page.getByTestId('textoSistemaPuntos'), 'La clasificación enseña el sistema del grupo creado').toHaveText('Victoria 3 · Empate 2 · Derrota 1');
    await expect(page.getByTestId('avisoSistemaPuntos'), 'El inicio no avisa en un grupo nuevo').toHaveCount(0);
  });
});

test('el asistente guarda un sistema personalizado', async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  await aplicarSesion(page, admin.email, admin.password);
  const nombre = `Custom ${Date.now().toString(36)}`;

  await completarAsistente(page, nombre);
  await page.getByTestId('presetPuntos-personalizado').click();
  await fillControlado(page.getByTestId('puntosVictoria'), '4');
  await fillControlado(page.getByTestId('puntosEmpate'), '2');
  await fillControlado(page.getByTestId('puntosDerrota'), '0');
  await page.getByTestId('botonPasoSiguiente').click();
  await page.getByTestId('botonCrearGrupo').click();
  await expect(page.getByTestId('tituloGrupoCreado'), 'Confirma el alta personalizada').toBeVisible({ timeout: 20000 });
  await page.getByTestId('botonIrAlGrupo').click();
  await expect(page, 'Entra al grupo personalizado').toHaveURL(/\/g\/[^/]+/, { timeout: 20000 });
  const slug = new URL(page.url()).pathname.split('/')[2];
  await irA(page, `/g/${slug}/clasificacion`);
  await expect(page.getByTestId('clasificacionTable'), 'La tabla del grupo personalizado carga').toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('textoSistemaPuntos'), 'La línea usa los puntos creados por el test').toHaveText('Victoria 4 · Empate 2 · Derrota 0');
});

test('un miembro ve la línea de puntos y el admin puede cambiarla', { tag: '@smoke' }, async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  const miembro = cuentaJugadorSinAdmin();
  await aplicarSesion(page, admin.email, admin.password);
  const grupo = await crearGrupoPorApi(page, `Linea ${Date.now().toString(36)}`, { victoria: 4, empate: 2, derrota: 0 });
  expect(grupo.invitacion, 'El alta deja un enlace de invitación').toMatch(/\/unirme\//);

  await aplicarSesion(page, miembro.email, miembro.password);
  const token = grupo.invitacion.split('/unirme/')[1];
  const unirse = await page.request.post(`/api/unirme/${token}`);
  expect(unirse.ok(), 'El miembro se une al grupo creado').toBeTruthy();
  await irA(page, `/g/${grupo.slug}`);
  await expect(page, 'El miembro entra al grupo creado').toHaveURL(new RegExp(`/g/${grupo.slug}`), { timeout: 20000 });

  await test.step('el miembro ve el sistema y no el enlace Cambiar', async () => {
    await irA(page, `/g/${grupo.slug}/clasificacion`);
    await expect(page.getByTestId('clasificacionTable'), 'La tabla carga').toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('textoSistemaPuntos'), 'El miembro ve los puntos del grupo creado').toHaveText('Victoria 4 · Empate 2 · Derrota 0');
    await expect(page.getByTestId('enlaceCambiarPuntos'), 'El miembro no ve Cambiar').toHaveCount(0);
    await page.getByTestId('botonComoSePuntua').click();
    await expect(page.getByTestId('tituloComoSePuntua'), 'Abre la explicación').toBeVisible();
    await expect(page.getByTestId('criteriosDesempate'), 'Explica el desempate real').toContainText('Más puntos.');
    await expect(page.getByTestId('criteriosDesempate'), 'El segundo criterio es partidos jugados').toContainText('más partidos jugados');
    await expect(page.getByTestId('hojaCambiarPuntos'), 'El miembro no cambia desde la hoja').toHaveCount(0);
  });

  await aplicarSesion(page, admin.email, admin.password);
  await irA(page, `/g/${grupo.slug}/clasificacion`);
  await expect(page.getByTestId('enlaceCambiarPuntos'), 'El admin ve Cambiar').toBeVisible({ timeout: 20000 });
  await page.getByTestId('enlaceCambiarPuntos').click();
  await expect(page, 'Cambiar abre la subpágina de puntos').toHaveURL(new RegExp(`/g/${grupo.slug}/administracion/puntos`));
  await expect(page.getByTestId('tituloConfigPuntos'), 'Cambiar abre el sistema de puntos').toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('presetPuntos-personalizado'), '4/2/0 aparece como personalizado').toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('puntosVictoria'), 'Muestra la victoria guardada').toHaveValue('4');
});

test('el admin cambia el sistema con confirmación y el aviso se puede cerrar', async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  await aplicarSesion(page, admin.email, admin.password);
  const grupo = await crearGrupoPorApi(page, `Cambio ${Date.now().toString(36)}`);
  const temporada = await page.request.get('/api/grupos/sistema-puntos');
  expect(temporada.ok(), 'Lee la temporada del grupo creado').toBeTruthy();
  const datos = await temporada.json() as { temporada_nombre: string | null };
  expect(datos.temporada_nombre, 'El grupo nuevo tiene temporada activa').toBeTruthy();

  await irA(page, `/g/${grupo.slug}`);
  await expect(page.getByTestId('avisoSistemaPuntos'), 'Un grupo nuevo no muestra el aviso').toHaveCount(0);

  await irA(page, `/g/${grupo.slug}/administracion/puntos`);
  await expect(page.getByTestId('tituloConfigPuntos'), 'Carga la subpágina de puntos').toBeVisible({ timeout: 20000 });
  await page.getByTestId('presetPuntos-clasico').click();
  await page.getByTestId('guardarPuntos').click();
  await expect(page.getByTestId('confirmarRecalculoPuntos'), 'Pide confirmación antes de recalcular').toBeVisible();
  await page.getByTestId('botonConfirmarRecalculo').click();
  await expect(page.getByTestId('confirmarRecalculoPuntos'), 'Cierra la confirmación al guardar').toHaveCount(0);

  await irA(page, `/g/${grupo.slug}/clasificacion`);
  await expect(page.getByTestId('textoSistemaPuntos'), 'La línea refleja el sistema confirmado').toHaveText('Victoria 3 · Empate 1 · Derrota 0');

  await irA(page, `/g/${grupo.slug}`);
  await expect(page.getByTestId('avisoSistemaPuntos'), 'Tras el cambio aparece el aviso').toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('textoAvisoSistemaPuntos'), 'El aviso nombra el sistema y la temporada del grupo creado').toHaveText(
    `Nuevo sistema de puntos: Victoria 3 · Empate 1 · Derrota 0. La clasificación de la ${datos.temporada_nombre} se ha recalculado.`,
  );
  await page.getByTestId('avisoSistemaPuntosCerrar').click();
  await expect(page.getByTestId('avisoSistemaPuntos'), 'El jugador puede cerrar el aviso').toHaveCount(0);
  await irA(page, `/g/${grupo.slug}`);
  await expect(page.getByTestId('avisoSistemaPuntos'), 'El aviso cerrado no vuelve en este navegador').toHaveCount(0);
});

test('el último partido enseña los puntos de cada equipo', async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  await aplicarSesion(page, admin.email, admin.password);
  const grupo = await crearGrupoPorApi(page, `Marcador ${Date.now().toString(36)}`);
  await irA(page, `/g/${grupo.slug}`);

  let partidoId = 0;
  for (let intento = 0; intento < 6 && !partidoId; intento += 1) {
    const creado = await page.request.post('/api/partidos', { data: { date: fechaPasada() } });
    if (creado.status() === 409) continue;
    expect(creado.ok(), 'Crea un partido pasado en el grupo del test').toBeTruthy();
    const cuerpo = await creado.json() as { id: number } | { id: number }[];
    partidoId = Array.isArray(cuerpo) ? cuerpo[0].id : cuerpo.id;
  }
  expect(partidoId, 'Hay un partido del test').toBeGreaterThan(0);

  const ficha = await page.request.get(`/api/partidos/${partidoId}/alineaciones`);
  expect(ficha.ok(), 'Lee el partido creado').toBeTruthy();
  const partido = (await ficha.json() as { data: { partido: { equipo1: { id: number }; equipo2: { id: number } } } }).data.partido;
  const miembro = cuentaJugadorSinAdmin();
  await aplicarSesion(page, miembro.email, miembro.password);
  const token = grupo.invitacion.split('/unirme/')[1];
  expect(token, 'El alta deja el token de invitación').toBeTruthy();
  const union = await page.request.post(`/api/unirme/${token}`);
  expect(union.ok(), `El segundo jugador se une al grupo creado (${union.status()})`).toBeTruthy();

  await aplicarSesion(page, admin.email, admin.password);
  await irA(page, `/g/${grupo.slug}`);
  const jugadoresRes = await page.request.get('/api/jugadores');
  expect(jugadoresRes.ok(), 'Lee la plantilla del grupo creado').toBeTruthy();
  const jugadores = ((await jugadoresRes.json()) as { data?: { id: number }[] }).data ?? [];
  expect(jugadores.length, 'El grupo del test tiene dos jugadores').toBeGreaterThanOrEqual(2);
  for (const jugador of jugadores.slice(0, 2)) {
    const alta = await page.request.post(`/api/partidos/${partidoId}/alineaciones/${jugador.id}`);
    expect(alta.ok(), 'Apunta a un jugador del grupo creado').toBeTruthy();
  }
  const armado = await page.request.patch(`/api/partidos/${partidoId}/alineaciones`, {
    data: {
      equipo1: { id: partido.equipo1.id, jugadores: [{ id: jugadores[0].id }] },
      equipo2: { id: partido.equipo2.id, jugadores: [{ id: jugadores[1].id }] },
    },
  });
  expect(armado.ok(), 'Asigna los dos equipos del partido creado').toBeTruthy();
  const guardado = await page.request.post(`/api/partidos/${partidoId}`, {
    data: {
      equipo1_goles: 3,
      equipo2_goles: 1,
      equipo1: { id: partido.equipo1.id },
      equipo2: { id: partido.equipo2.id },
    },
  });
  expect(guardado.ok(), `Guarda el resultado del partido del test (${guardado.status()})`).toBeTruthy();

  await irA(page, `/g/${grupo.slug}`);
  const tarjeta = page.getByTestId('ultimoPartidoDiv');
  await expect(tarjeta, 'La portada enseña el último partido creado').toBeVisible({ timeout: 20000 });
  await expect(tarjeta.getByTestId('puntos-equipo').nth(0), 'El ganador suma 3').toHaveText('+3');
  await expect(tarjeta.getByTestId('puntos-equipo').nth(1), 'El perdedor suma 1').toHaveText('+1');
});

test('la clasificación ya no muestra la columna S', { tag: '@smoke' }, async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  await aplicarSesion(page, admin.email, admin.password);
  const grupo = await crearGrupoPorApi(page, `Tabla ${Date.now().toString(36)}`);
  await irA(page, `/g/${grupo.slug}/clasificacion`);
  const cabecera = page.getByTestId('headerTableClasificacion');
  await expect(cabecera, 'La tabla del grupo creado carga').toBeVisible({ timeout: 20000 });
  await expect(cabecera.getByText('Sancionados', { exact: true }), 'No aparece Sancionados').toHaveCount(0);
  await expect(cabecera.getByText('S', { exact: true }), 'No aparece la sigla S').toHaveCount(0);
  await expect(cabecera.getByText('P', { exact: true }), 'Sigue la columna de perdidos').toBeVisible();
});

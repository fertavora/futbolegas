import { createHash, randomBytes } from 'crypto';
import { expect, test, type Page } from '@playwright/test';
import dayjs from '@/lib/dayjsConfig';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { NOTA_COPIAR_ENLACE } from '@/lib/invitacionesAdmin';
import { adminRest } from './helpers/adminRest';
import { cuentaJugadorPrincipal, cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import {
  borrarFila,
  crearPartidoDePrueba,
  equiposYTemporadaActual,
  headersAdmin,
} from './helpers/partidoDePrueba';
import { peticionApp } from './helpers/peticionApp';
import { aplicarSesion } from './helpers/sesionNavegador';
import { irA } from './helpers/irA';
import {
  ClasificacionPage,
  InvitacionesPage,
  ObjecionesPage,
  PartidosPage,
  ProximoPartidoPage,
} from './pageobjects';

function credencialesAdmin() {
  return {
    email: process.env.TEST_USER_EMAIL || 'admin@futbolegas.com',
    password: process.env.TEST_USER_PASSWORD || 'password123',
  };
}

function marcaUnica() {
  return `zzd${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

function dorsalLibre() {
  return 80000 + Math.floor(Math.random() * 15000);
}

async function columnasDe(page: Page, testId: string) {
  return page.getByTestId(testId).evaluate((nodo) => {
    const estilo = getComputedStyle(nodo);
    if (estilo.display !== 'grid') return 0;
    return estilo.gridTemplateColumns.split(' ').filter((trozo) => trozo.length > 0).length;
  });
}

async function crearJugador(nombre: string) {
  const response = await adminRest('/rest/v1/jugadores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      nombre,
      dorsal: dorsalLibre(),
      posicion_principal: 'defensa',
      nivel: 'paquete',
    }),
  });
  expect(response.ok, `El jugador de prueba se crea (${response.status})`).toBeTruthy();
  const filas = await response.json() as { id: number }[];
  expect(filas.length, 'La alta devuelve el jugador creado').toBe(1);
  const gruposRes = await adminRest('/rest/v1/grupos?select=id&slug=eq.ex-compis-uni');
  const grupos = await gruposRes.json() as { id: number }[];
  await adminRest('/rest/v1/grupo_miembros', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ grupo_id: grupos[0].id, jugador_id: filas[0].id, rol: 'jugador', activo: true }),
  });
  return filas[0].id;
}

async function crearProximoSiFalta(page: Page): Promise<number | null> {
  const { email, password } = credencialesAdmin();
  await aplicarSesion(page, email, password);
  await irA(page, '/proximoPartido');
  const ficha = page.getByTestId('proximo-partido-ficha');
  const vacio = page.getByTestId('proximoPartidoVacio');
  await expect(ficha.or(vacio), 'El próximo partido termina de cargar').toBeVisible({ timeout: 30000 });
  if (await ficha.count()) return null;

  const { equipo1Id, equipo2Id, temporada } = await equiposYTemporadaActual(page);
  const fin = dayjs.utc(`${temporada.fecha_fin}T23:59:59`);
  let cursor = dayjs.utc(nowInLeagueTimezone()).add(2, 'hour');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  expect(url, 'Hay URL local de Supabase').toBeTruthy();
  for (let intento = 0; intento < 8 && !cursor.isAfter(fin); intento += 1) {
    const fecha = cursor.format('YYYY-MM-DDTHH:mm:ss');
    const res = await fetch(`${url}/rest/v1/partidos`, {
      method: 'POST',
      headers: await headersAdmin(),
      body: JSON.stringify({
        fecha,
        temporada_id: temporada.id,
        grupo_id: temporada.grupo_id,
        equipo1_id: equipo1Id,
        equipo2_id: equipo2Id,
      }),
    });
    if (res.status === 409) {
      cursor = cursor.add(1, 'day');
      continue;
    }
    expect(res.ok, `El próximo partido de prueba se crea (${res.status})`).toBeTruthy();
    const filas = await res.json() as { id: number }[];
    return filas[0].id;
  }
  return null;
}

test('en escritorio el próximo partido separa inscritos y cancha', { tag: '@smoke' }, async ({ page }) => {
  const creado = await crearProximoSiFalta(page);
  try {
    const proximo = new ProximoPartidoPage(page);
    await proximo.goto();
    await proximo.esperarSesion();
    await expect(proximo.ficha, 'Hay un próximo partido para componer las columnas').toBeVisible({ timeout: 30000 });

    await test.step('a la izquierda las inscripciones y a la derecha la cancha, más ancha', async () => {
      await expect(proximo.rejilla, 'La rejilla de 12 columnas está montada').toBeVisible();
      expect(await columnasDe(page, 'rejilla-proximo'), 'La rejilla usa 12 columnas').toBe(12);
      const inscripciones = await proximo.columnaInscripciones.boundingBox();
      const cancha = await proximo.columnaCancha.boundingBox();
      expect(inscripciones && cancha, 'Las dos columnas tienen caja').toBeTruthy();
      expect(cancha!.x, 'La cancha queda a la derecha de las inscripciones').toBeGreaterThan(inscripciones!.x + inscripciones!.width - 4);
      expect(Math.abs(cancha!.y - inscripciones!.y), 'Las dos columnas arrancan en la misma fila').toBeLessThan(24);
      const ratio = cancha!.width / inscripciones!.width;
      expect(ratio, 'La cancha ocupa más ancho que las inscripciones').toBeGreaterThan(1.2);
      expect(ratio, 'La cancha no se come la columna de inscripciones').toBeLessThan(1.7);
      expect(
        await proximo.columnaCancha.evaluate((nodo) => getComputedStyle(nodo).position),
        'La cancha se queda fija al hacer scroll',
      ).toBe('sticky');
    });

    await test.step('sin sesión no hay acciones de admin y el jugador ve cómo apuntarse', async () => {
      await page.context().clearCookies();
      await proximo.goto();
      await expect(page, 'Sin sesión va al acceso').toHaveURL(/acceso-jugadores|login/);
      await expect(proximo.buttonArmarEquipos, 'Sin sesión no se arman equipos').toHaveCount(0);
      await expect(page.getByTestId('editarPartidoFecha'), 'Sin sesión no se edita la fecha').toHaveCount(0);
    });

    await test.step('por debajo de lg vuelve el apilado móvil', async () => {
      const { email, password } = credencialesAdmin();
      await aplicarSesion(page, email, password);
      await proximo.goto();
      await proximo.esperarSesion();
      await page.setViewportSize({ width: 1023, height: 800 });
      expect(await columnasDe(page, 'rejilla-proximo'), 'Por debajo de lg no hay rejilla').toBe(0);
      if (await proximo.equiposArmados.count()) {
        await expect(proximo.columnaInscripciones.getByTestId('inscripcion-listas'), 'En móvil los inscritos no se duplican si ya hay equipos').toBeHidden();
        await expect(page.getByTestId('suplentes-campo'), 'En móvil los suplentes siguen bajo el campo').toBeVisible();
      } else {
        await expect(proximo.avisoSinArmar, 'En móvil no aparece el estado vacío de la cancha').toBeHidden();
        await expect(proximo.listas, 'En móvil siguen las listas de inscripción').toBeVisible();
      }
    });
  } finally {
    if (creado) await borrarFila('partidos', creado);
  }
});

test('un jugador conserva la inscripción y no arma equipos', { tag: '@smoke' }, async ({ page }) => {
  const creado = await crearProximoSiFalta(page);
  try {
    const cuenta = cuentaJugadorSinAdmin();
    await aplicarSesion(page, cuenta.email, cuenta.password);
    const proximo = new ProximoPartidoPage(page);
    await proximo.goto();
    await proximo.esperarSesion();
    await expect(proximo.ficha, 'Hay un próximo partido').toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('cuentaHeader'), 'La ficha de jugador no es admin').toHaveAttribute('data-es-admin', 'false');
    await expect(proximo.buttonArmarEquipos, 'Un jugador no arma equipos').toHaveCount(0);

    if (await proximo.equiposArmados.count()) {
      await expect(proximo.columnaInscripciones.getByTestId('inscripcion-listas'), 'El jugador ve a los inscritos').toBeVisible();
    } else {
      await expect(proximo.avisoSinArmar, 'El jugador ve que aún no hay equipos').toBeVisible();
      await expect(proximo.columnaCancha.getByTestId('armarEquiposProximoPartido'), 'El aviso no incluye el botón de armar').toHaveCount(0);
      const accion = proximo.columnaInscripciones.getByTestId('tu-estado')
        .or(proximo.columnaInscripciones.getByTestId('sin-ficha'))
        .or(proximo.columnaInscripciones.getByTestId('estado-solo-lectura'));
      await expect(accion, 'El jugador conserva su acción de inscripción').toBeVisible();
    }
  } finally {
    if (creado) await borrarFila('partidos', creado);
  }
});

test('crear partido en próximo partido solo lo ve el admin', { tag: '@smoke' }, async ({ page }) => {
  await page.route(/\/api\/partidos\?/, async (route) => {
    if (route.request().method() === 'GET' && route.request().url().includes('filter=next')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [] }),
      });
      return;
    }
    await route.continue();
  });
  const proximo = new ProximoPartidoPage(page);

  await test.step('sin sesión no aparece el botón', async () => {
    await page.context().clearCookies();
    await proximo.goto();
    await expect(page, 'Sin sesión va al acceso').toHaveURL(/acceso-jugadores|login/);
    await expect(proximo.crearPartido, 'Sin sesión no se crea el partido').toHaveCount(0);
  });

  await test.step('un jugador tampoco lo ve', async () => {
    const cuenta = cuentaJugadorSinAdmin();
    await aplicarSesion(page, cuenta.email, cuenta.password);
    await proximo.goto();
    await proximo.esperarSesion();
    await expect(page.getByTestId('cuentaHeader'), 'La ficha de jugador no es admin').toHaveAttribute('data-es-admin', 'false');
    await expect(proximo.crearPartido, 'Un jugador no crea el partido').toHaveCount(0);
  });

  await test.step('el admin abre el mismo diálogo de alta', async () => {
    const { email, password } = credencialesAdmin();
    await aplicarSesion(page, email, password);
    await proximo.goto();
    await proximo.esperarSesion();
    await expect(page.getByRole('button', { name: 'Crear partido' }), 'El botón primario se llama Crear partido').toBeVisible();
    await expect(proximo.vacio.getByTestId('crear-partido-resumen'), 'El botón está en el vacío').toBeVisible();
    await proximo.crearPartido.click();
    await expect(page.getByTestId('crear-partido-panel'), 'Se abre el calendario del alta').toBeVisible();
    await expect(page.getByTestId('crear-partido-hora'), 'La hora viene precargada').toHaveValue(/^\d{2}:\d{2}$/);
    await expect(page.getByRole('button', { name: 'Programar partido' }), 'El día habitual deja programar').toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('crear-partido-panel'), 'El calendario se cierra').toBeHidden();
  });
});

test('el admin arma equipos desde la cancha cuando aún no están armados', { tag: '@smoke' }, async ({ page }) => {
  const creado = await crearProximoSiFalta(page);
  try {
    const { email, password } = credencialesAdmin();
    await aplicarSesion(page, email, password);
    const proximo = new ProximoPartidoPage(page);
    await proximo.goto();
    await proximo.esperarSesion();
    await expect(proximo.ficha, 'Hay un próximo partido').toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('cuentaHeader'), 'La sesión es de admin').toHaveAttribute('data-es-admin', 'true');

    if (await proximo.equiposArmados.count()) {
      await expect(proximo.buttonArmarEquipos, 'Con los equipos ya armados no se vuelve a ofrecer').toHaveCount(0);
      await expect(proximo.columnaCancha.getByTestId('campo'), 'La cancha muestra el campo').toBeVisible();
    } else {
      await expect(proximo.avisoSinArmar, 'La cancha explica que faltan los equipos').toBeVisible();
      if (await proximo.buttonArmarEquipos.count()) {
        await expect(proximo.columnaCancha.getByTestId('armarEquiposProximoPartido'), 'Armar equipos está en la cancha').toBeVisible();
        await expect(proximo.columnaInscripciones.getByTestId('armarEquiposProximoPartido'), 'Armar equipos no se queda con las inscripciones').toHaveCount(0);
      }
      if (await page.getByTestId('editarPartidoFecha').count()) {
        await expect(proximo.columnaInscripciones.getByTestId('editarPartidoFecha'), 'Editar fecha se queda con las inscripciones').toBeVisible();
      }
    }
  } finally {
    if (creado) await borrarFila('partidos', creado);
  }
});

test('en escritorio los partidos van en rejilla y la clasificación ensancha las cabeceras', { tag: '@smoke' }, async ({ page }) => {
  const { email, password } = credencialesAdmin();
  await aplicarSesion(page, email, password);
  const primero = await crearPartidoDePrueba(page);
  const segundo = await crearPartidoDePrueba(page);
  try {
    const partidos = new PartidosPage(page);
    await partidos.goto();
    await partidos.isReady();

    await test.step('la temporada y el selector comparten la cabecera', async () => {
      const titulo = await partidos.heading.boundingBox();
      const selector = await partidos.seasonSelector.boundingBox();
      expect(titulo && selector, 'Hay título y selector').toBeTruthy();
      expect(selector!.x, 'El selector queda a la derecha del nombre').toBeGreaterThan(titulo!.x + titulo!.width);
      expect(Math.abs(selector!.y - titulo!.y), 'Van en la misma fila').toBeLessThan(40);
    });

    await test.step('la rejilla es de 2 columnas y de 3 en 2xl', async () => {
      await expect(partidos.rejilla, 'Hay rejilla de partidos').toBeVisible();
      expect(await columnasDe(page, 'rejilla-partidos'), 'A 1280 px hay 2 columnas').toBe(2);
      const tarjeta = page.locator(`[data-testid="partido-card-item"][data-partido-id="${primero.id}"]`);
      await expect(tarjeta, 'El partido creado está en la rejilla').toBeVisible();

      await page.setViewportSize({ width: 1536, height: 900 });
      expect(await columnasDe(page, 'rejilla-partidos'), 'En 2xl hay 3 columnas').toBe(3);

      await page.setViewportSize({ width: 1023, height: 800 });
      expect(await columnasDe(page, 'rejilla-partidos'), 'Por debajo de lg la lista deja de ser rejilla').toBe(0);
      await page.setViewportSize({ width: 1280, height: 800 });
      await tarjeta.click();
      await expect(page, 'La tarjeta abre el detalle de ese partido').toHaveURL(new RegExp(`/partidoDetalle/${primero.id}$`));
    });

    const clasificacion = new ClasificacionPage(page);
    await clasificacion.goto();
    await clasificacion.isReady();

    await test.step('la cabecera es una fila y el orden es el de la API', async () => {
      const titulo = await clasificacion.titulo.boundingBox();
      const selector = await clasificacion.seasonSelector.boundingBox();
      expect(titulo && selector, 'Hay título y selector').toBeTruthy();
      expect(selector!.x, 'El selector queda a la derecha del título').toBeGreaterThan(titulo!.x + titulo!.width);
      const respuesta = await page.request.get('/api/clasificacion');
      expect(respuesta.ok(), 'La clasificación responde').toBeTruthy();
      const cuerpo = await respuesta.json() as { data: { id: number }[] };
      const ids = await clasificacion.jugadorRow.evaluateAll((nodos) => nodos.map((nodo) => nodo.getAttribute('data-jugador-id')));
      expect(ids, 'La tabla conserva el orden oficial').toEqual(cuerpo.data.map((fila) => String(fila.id)));
    });

    await test.step('en escritorio las cabeceras están completas y en móvil vuelven las siglas', async () => {
      const cabecera = page.getByTestId('headerTableClasificacion');
      for (const nombre of ['Jugador', 'Pts', 'Jugados', 'Ganados', 'Empatados', 'Perdidos', 'Sancionados']) {
        await expect(cabecera.getByText(nombre, { exact: true }), `Se ve la cabecera ${nombre}`).toBeVisible();
      }
      const ancho = await clasificacion.pagina.boundingBox();
      expect(ancho?.width, 'La clasificación usa el ancho de escritorio').toBeGreaterThan(700);

      await page.setViewportSize({ width: 1023, height: 800 });
      await expect(cabecera.getByText('Jugados', { exact: true }), 'En móvil no se ve Jugados').toBeHidden();
      await expect(cabecera.getByText('J', { exact: true }), 'En móvil se ve la sigla J').toBeVisible();
      await expect(cabecera.getByText('Pts', { exact: true }), 'Pts se mantiene').toBeVisible();
      await expect(cabecera.getByText('Jugador', { exact: true }), 'En móvil el nombre de jugador no ocupa la cabecera').toBeHidden();
    });
  } finally {
    await borrarFila('partidos', primero.id);
    await borrarFila('partidos', segundo.id);
  }
});

test('objeciones e invitaciones son solo de admin', { tag: '@smoke' }, async ({ page }) => {
  await test.step('sin sesión no se ve el nivel ni la tabla', async () => {
    const objeciones = await page.request.get('/api/admin/objeciones-nivel');
    const invitaciones = await page.request.get('/api/admin/invitaciones');
    expect(objeciones.status(), 'Sin sesión las objeciones responden 401').toBe(401);
    expect(invitaciones.status(), 'Sin sesión las invitaciones responden 401').toBe(401);
    await irA(page, '/administracion/objeciones');
    await expect(page, 'Sin sesión va al login').toHaveURL(/\/login/);
    await expect(page.getByTestId('objecion-nivel-desde'), 'Sin sesión no se ve el nivel').toHaveCount(0);
  });

  await test.step('un jugador tampoco entra', async () => {
    const cuenta = cuentaJugadorSinAdmin();
    await aplicarSesion(page, cuenta.email, cuenta.password);
    const objeciones = await page.request.get('/api/admin/objeciones-nivel');
    const invitaciones = await page.request.get('/api/admin/invitaciones');
    expect(objeciones.status(), 'Un jugador no lee objeciones').toBe(403);
    expect(invitaciones.status(), 'Un jugador no lee invitaciones').toBe(403);
    await irA(page, '/administracion/invitaciones');
    await expect(page, 'El jugador vuelve a su perfil').toHaveURL(/\/mi-perfil$/);
    await expect(page.getByTestId('tabla-invitaciones'), 'El jugador no ve la tabla').toHaveCount(0);
  });
});

test('el admin resuelve una objeción creada por el test', { tag: '@smoke' }, async ({ page }) => {
  const marca = marcaUnica();
  const motivo = `Motivo ${marca}`;
  const objetado = await crearJugador(`Objetado ${marca}`);
  const cuenta = cuentaJugadorSinAdmin();
  await aplicarSesion(page, cuenta.email, cuenta.password);
  const alta = await peticionApp(page, 'POST', `/api/jugadores/${objetado}/objeciones`, {
    nivel_sugerido: 'federado',
    motivo,
  });
  expect(alta.status, `La objeción de prueba se crea (${alta.status})`).toBe(201);

  try {
    const { email, password } = credencialesAdmin();
    await aplicarSesion(page, email, password);
    const objeciones = new ObjecionesPage(page);
    await page.route('**/api/admin/objeciones-nivel', async (route) => {
      if (route.request().method() !== 'GET' || route.request().url().includes('/api/admin/objeciones-nivel/')) {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [] }),
      });
    });
    await objeciones.goto();
    await expect(objeciones.vacio, 'Sin filas dice que no hay objeciones').toHaveText('No hay objeciones pendientes');
    await expect(objeciones.contador, 'El contador del título es cero').toHaveText('0');
    await page.unroute('**/api/admin/objeciones-nivel');

    await objeciones.goto();
    await objeciones.isReady();
    const fila = objeciones.filaDe(objetado);

    await test.step('la fila muestra al jugador creado, los niveles y el motivo', async () => {
      await expect(fila, 'La objeción creada está en la tabla').toBeVisible();
      await expect(fila.getByTestId('objecion-nombre-objetado'), 'La fila es la del jugador creado').toHaveText(`Objetado ${marca}`);
      await expect(fila.getByTestId('objecion-nivel-desde'), 'El nivel actual es el que se guardó').toHaveText('Paquete');
      await expect(fila.getByTestId('objecion-nivel-hasta'), 'El nivel propuesto es el que se guardó').toHaveText('Federado');
      await expect(fila.getByTestId('objecion-motivo-admin'), 'El motivo es el que escribió el test').toHaveText(motivo);
      const aceptar = await fila.getByTestId('objecion-aceptar').boundingBox();
      const rechazar = await fila.getByTestId('objecion-rechazar').boundingBox();
      expect(aceptar && rechazar, 'Hay aceptar y rechazar').toBeTruthy();
      expect(rechazar!.x, 'Las acciones van en la misma línea').toBeGreaterThan(aceptar!.x + aceptar!.width - 4);
      expect(Math.abs(rechazar!.y - aceptar!.y), 'Aceptar y rechazar comparten fila').toBeLessThan(12);
    });

    await test.step('rechazar quita la fila y baja el contador del menú', async () => {
      const contador = page.getByTestId('contadorObjeciones');
      const antes = Number(await contador.innerText());
      await fila.getByTestId('objecion-rechazar').click();
      await expect(fila, 'La objeción resuelta sale de la tabla').toHaveCount(0);
      await expect(contador, 'El menú descuenta la objeción').toHaveText(String(antes - 1));
    });
  } finally {
    await adminRest(`/rest/v1/objeciones_nivel?jugador_objetado_id=eq.${objetado}`, { method: 'DELETE' });
    await borrarFila('jugadores', objetado);
  }
});

test('el admin genera, copia y revoca una invitación', { tag: '@smoke' }, async ({ page }) => {
  const marca = marcaUnica();
  const jugadorId = await crearJugador(`Invitado ${marca}`);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

  try {
    const { email, password } = credencialesAdmin();
    await aplicarSesion(page, email, password);
    const invitaciones = new InvitacionesPage(page);
    await invitaciones.goto();
    await invitaciones.isReady();

    await test.step('sin filas de la API la tabla dice que no hay pendientes', async () => {
      await page.route('**/api/admin/invitaciones', async (route) => {
        if (route.request().method() !== 'GET') {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: [] }),
        });
      });
      await invitaciones.goto();
      await expect(invitaciones.vacio, 'El vacío es el texto acordado').toHaveText('No hay invitaciones pendientes');
      await page.unroute('**/api/admin/invitaciones');
    });

    let id = '';
    await test.step('generar para el jugador creado deja la fila y el enlace', async () => {
      await invitaciones.goto();
      await invitaciones.isReady();
      await invitaciones.selector.click();
      await invitaciones.opcionJugador(jugadorId).click();
      const espera = page.waitForResponse((respuesta) => (
        respuesta.url().includes('/api/admin/invitaciones') && respuesta.request().method() === 'POST'
      ));
      await invitaciones.generar.click();
      const respuesta = await espera;
      expect(respuesta.ok(), 'La invitación se crea').toBeTruthy();
      const cuerpo = await respuesta.json() as { id: string; path: string };
      id = cuerpo.id;
      await expect(invitaciones.enlace, 'El enlace generado se puede leer').toHaveValue(new RegExp(`${cuerpo.path}$`));
      const fila = invitaciones.filaDe(id);
      await expect(fila.getByTestId('invitacion-jugador'), 'La fila nombra al jugador creado').toHaveText(`Invitado ${marca}`);
      await expect(fila.getByTestId('invitacion-estado'), 'La fila está pendiente').toContainText('Pendiente');
      await expect(page.getByTestId('nota-enlace-invitacion'), 'La nota está sobre la tabla').toHaveText(NOTA_COPIAR_ENLACE);
      await fila.getByTestId('copiarEnlaceInvitacion').click();
      await expect.poll(
        () => page.evaluate(() => navigator.clipboard.readText()),
        { message: 'Copiar enlace deja la URL en el portapapeles' },
      ).toContain(cuerpo.path);
    });

    await test.step('revocar quita la fila', async () => {
      const fila = invitaciones.filaDe(id);
      await fila.getByTestId('revocarInvitacion').click();
      await expect(fila, 'La invitación revocada sale de la tabla').toHaveCount(0);
      id = '';
    });
  } finally {
    await adminRest(`/rest/v1/invitaciones?jugador_id=eq.${jugadorId}`, { method: 'DELETE' });
    await borrarFila('jugadores', jugadorId);
  }
});

test('una invitación antigua solo se puede revocar', { tag: '@smoke' }, async ({ page }) => {
  const marca = marcaUnica();
  const jugadorId = await crearJugador(`Antigua ${marca}`);
  const token = randomBytes(32).toString('base64url');
  const alta = await adminRest('/rest/v1/invitaciones', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      token_hash: createHash('sha256').update(token).digest('hex'),
      jugador_id: jugadorId,
      expires_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    }),
  });
  expect(alta.ok, `La invitación antigua se crea (${alta.status})`).toBeTruthy();
  const [filaAlta] = await alta.json() as { id: string }[];

  try {
    const { email, password } = credencialesAdmin();
    await aplicarSesion(page, email, password);
    const invitaciones = new InvitacionesPage(page);
    await invitaciones.goto();
    await invitaciones.isReady();
    const fila = invitaciones.filaDe(filaAlta.id);
    await expect(fila.getByTestId('invitacion-jugador'), 'La fila es la del jugador creado').toHaveText(`Antigua ${marca}`);
    await expect(page.getByTestId('nota-enlace-invitacion'), 'La nota está sobre la tabla').toHaveText(NOTA_COPIAR_ENLACE);
    await expect(fila.getByTestId('copiarEnlaceInvitacion'), 'Una invitación antigua no ofrece copiar').toHaveCount(0);
    await expect(fila.getByTestId('revocarInvitacion'), 'La invitación antigua se puede revocar').toBeVisible();
  } finally {
    await adminRest(`/rest/v1/invitaciones?id=eq.${filaAlta.id}`, { method: 'DELETE' });
    await borrarFila('jugadores', jugadorId);
  }
});

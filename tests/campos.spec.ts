import { expect, test, type Page } from '@playwright/test';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { aplicarSesion } from './helpers/sesionNavegador';
import { cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import { borrarFila, headersAdmin } from './helpers/partidoDePrueba';
import { irA } from './helpers/irA';
import { CampoPage } from './pageobjects';

const SLUG = 'ex-compis-uni';
const MAPS_CON_COORDS = 'https://www.google.com/maps/@40.4168,-3.7038,16z';

function fechaFuturaUnica(): string {
  const ahora = nowInLeagueTimezone();
  const base = new Date(`${ahora.slice(0, 10)}T12:00:00`);
  base.setDate(base.getDate() + 21);
  const pad = (n: number) => String(n).padStart(2, '0');
  const segundos = Date.now() % 50;
  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}T18:${pad(segundos)}:00`;
}

function fechaPasadaUnica(): string {
  const ahora = nowInLeagueTimezone();
  const base = new Date(`${ahora.slice(0, 10)}T12:00:00`);
  base.setDate(base.getDate() - 2);
  const pad = (n: number) => String(n).padStart(2, '0');
  const segundos = Date.now() % 50;
  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}T17:${pad(segundos)}:00`;
}

async function temporadaDelGrupo(): Promise<{ id: number; grupo_id: number }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const hoy = nowInLeagueTimezone().slice(0, 10);
  const response = await fetch(
    `${url}/rest/v1/temporadas?select=id,grupo_id,fecha_inicio,fecha_fin,grupos!inner(slug)&grupos.slug=eq.${SLUG}&order=fecha_inicio.desc`,
    { headers: await headersAdmin() },
  );
  expect(response.ok, 'El listado de temporadas del grupo responde').toBeTruthy();
  const filas = await response.json() as { id: number; grupo_id: number; fecha_inicio: string; fecha_fin: string | null }[];
  const temporada = filas.find((fila) => fila.fecha_inicio <= hoy && (fila.fecha_fin == null || fila.fecha_fin >= hoy));
  expect(temporada, 'Hay una temporada que cubre hoy').toBeTruthy();
  return { id: temporada!.id, grupo_id: temporada!.grupo_id };
}

async function crearPartidoConCampo(page: Page, fecha: string, campoId: number): Promise<number> {
  const altaApi = await page.request.post('/api/partidos', {
    data: { date: fecha, campo_id: campoId },
  });
  if (altaApi.ok()) {
    const creado = await altaApi.json() as { id: number }[];
    const id = creado[0]?.id ?? 0;
    expect(id, 'El partido creado por API tiene id').toBeGreaterThan(0);
    return id;
  }

  const temporada = await temporadaDelGrupo();
  const equipos = await page.request.get('/api/equipos');
  expect(equipos.ok(), 'El listado de equipos responde').toBeTruthy();
  const lista = (await equipos.json() as { data?: { id: number }[] }).data ?? [];
  expect(lista.length, 'Hacen falta dos equipos para el partido de prueba').toBeGreaterThanOrEqual(2);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const alta = await fetch(`${url}/rest/v1/partidos`, {
    method: 'POST',
    headers: await headersAdmin(),
    body: JSON.stringify({
      fecha,
      temporada_id: temporada.id,
      grupo_id: temporada.grupo_id,
      equipo1_id: lista[0].id,
      equipo2_id: lista[1].id,
      equipo1_goles: null,
      equipo2_goles: null,
      campo_id: campoId,
    }),
  });
  const body = await alta.text();
  expect(alta.ok, `El partido de prueba se crea (${alta.status} ${body})`).toBeTruthy();
  const [partido] = JSON.parse(body) as { id: number }[];
  expect(partido?.id, 'El partido de prueba tiene id').toBeGreaterThan(0);
  return partido.id;
}

async function crearCampoApi(page: Page, nombre: string, maps = MAPS_CON_COORDS) {
  const alta = await page.request.post('/api/campos', {
    data: {
      nombre,
      notas: 'Césped artificial',
      google_maps_url: maps,
    },
  });
  expect(alta.ok(), 'El admin crea el campo por API').toBeTruthy();
  const payload = await alta.json() as { data?: { id: number } };
  const id = Number(payload.data?.id);
  expect(id, 'El alta devuelve el id del campo').toBeGreaterThan(0);
  return id;
}

test('sin sesión la página del campo pide acceso', async ({ page }) => {
  await irA(page, `/g/${SLUG}/campos/1`);
  await expect(page, 'Sin sesión no se muestra el campo').toHaveURL(/acceso-jugadores|login/);
  await expect(page.getByTestId('paginaCampo'), 'No aparece la ficha del campo').toHaveCount(0);
});

test('el admin crea un campo, lo asigna a un partido y abre el mapa', { tag: '@smoke' }, async ({ page }) => {
  test.setTimeout(120_000);
  const marca = Date.now().toString(36);
  const nombreCampo = `Campo ${marca}`;
  let campoId = 0;
  let partidoPasadoId = 0;
  let partidoFuturoId = 0;
  let campoPrevio: number | null | undefined;
  let partidoExistenteId = 0;

  await aplicarSesion(page, process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);

  try {
    await test.step('configuración crea el campo y lo deja como habitual', async () => {
      await irA(page, `/g/${SLUG}/configuracion`);
      await expect(page.getByTestId('paginaConfiguracion'), 'La configuración carga').toBeVisible();
      await expect(page.getByTestId('configNuevoCampo-direccion'), 'El formulario ya no pide dirección').toHaveCount(0);
      await expect(page.getByTestId('configNuevoCampo-maps-ayuda'), 'La ayuda del enlace está visible').toHaveText('Pega el enlace de Google Maps (botón Compartir)');
      await page.getByTestId('configNuevoCampo-maps-como').click();
      await expect(page.getByTestId('configNuevoCampo-maps-pasos'), 'Los tres pasos para copiar el enlace se despliegan').toBeVisible();
      await expect(page.getByTestId('configNuevoCampo-maps-paso-1'), 'El primer paso explica abrir Maps').toBeVisible();
      await expect(page.getByTestId('configNuevoCampo-maps-paso-2'), 'El segundo paso explica Compartir').toBeVisible();
      await expect(page.getByTestId('configNuevoCampo-maps-paso-3'), 'El tercer paso explica pegar el enlace').toBeVisible();
      await page.getByTestId('configNuevoCampo-nombre').fill(nombreCampo);
      await page.getByTestId('configNuevoCampo-notas').fill('Césped artificial');
      await page.getByTestId('configNuevoCampo-maps').fill(MAPS_CON_COORDS);
      await expect(page.getByTestId('configNuevoCampo-ubicacion-ok'), 'Al pegar el enlace se detecta la ubicación').toBeVisible();
      await expect(page.getByTestId('configNuevoCampo-minimapa'), 'La vista previa muestra el minimapa').toBeVisible();
      await page.getByTestId('configNuevoCampo-guardar').click();
      await expect(page.getByTestId('listaCamposConfig'), 'El campo creado aparece en la lista').toContainText(nombreCampo);

      const lista = await page.request.get('/api/campos');
      expect(lista.ok(), 'La API lista los campos del grupo').toBeTruthy();
      const payload = await lista.json() as { data?: { id: number; nombre: string; lat: number | null; lng: number | null }[] };
      const creado = (payload.data ?? []).find((campo) => campo.nombre === nombreCampo);
      expect(creado, 'El campo creado por el test está en la API').toBeTruthy();
      expect(creado!.lat, 'El alta guarda la latitud del enlace').toBe(40.4168);
      expect(creado!.lng, 'El alta guarda la longitud del enlace').toBe(-3.7038);
      campoId = creado!.id;

      await page.getByTestId('configCampoDefecto').selectOption(String(campoId));
      await page.getByTestId('guardarCampoDefecto').click();
    });

    await test.step('la página del campo enseña mapa a ancho completo y cómo llegar', async () => {
      const campo = new CampoPage(page);
      await campo.goto(SLUG, campoId);
      await campo.isReady();
      await expect(campo.nombre, 'El título es el nombre creado').toHaveText(nombreCampo);
      await expect(page.getByTestId('campoDireccion'), 'La ficha ya no muestra la tarjeta de dirección').toHaveCount(0);
      await expect(campo.mapa, 'El mapa está justo debajo del nombre').toBeVisible();
      const caja = await campo.mapa.boundingBox();
      expect(caja, 'El mapa tiene caja visible').toBeTruthy();
      expect(caja?.height ?? 0, 'El mapa tiene altura fija cercana a 200 px').toBeGreaterThan(180);
      expect(caja?.height ?? 0, 'El mapa no crece como un 16:9 alto').toBeLessThan(220);
      const pagina = await campo.raiz.boundingBox();
      expect(pagina, 'La página del campo tiene caja').toBeTruthy();
      expect(caja?.width ?? 0, 'El mapa ocupa el ancho útil de la ficha').toBeGreaterThan((pagina?.width ?? 0) * 0.85);
      await expect(campo.iframe, 'El iframe del mapa tiene src de embed').toHaveAttribute('src', /output=embed/);
      await expect(campo.iframe, 'El embed usa las coordenadas, no un texto de búsqueda').toHaveAttribute('src', /q=40\.4168/);
      await expect(campo.iframe, 'El embed no pide API key').not.toHaveAttribute('src', /[?&]key=/);
      const href = await campo.comoLlegar.getAttribute('href');
      expect(href, 'Cómo llegar abre indicaciones de Google Maps').toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=/);
      await expect(campo.notas, 'Las notas prácticas se muestran').toHaveText('Césped artificial');
    });

    await test.step('el detalle del partido muestra el campo y Cómo llegar', async () => {
      partidoPasadoId = await crearPartidoConCampo(page, fechaPasadaUnica(), campoId);
      await irA(page, `/g/${SLUG}/partidoDetalle/${partidoPasadoId}`);
      await expect(page.getByTestId('partido-detalle'), 'El detalle carga').toBeVisible();
      await expect(page.getByTestId('fila-campo-partido'), 'El detalle muestra la fila del campo').toBeVisible();
      await expect(page.getByTestId('nombre-campo-partido'), 'El detalle nombra el campo creado').toHaveText(nombreCampo);
      await expect(page.getByTestId('como-llegar-partido'), 'Hay un enlace Cómo llegar').toHaveAttribute('href', /google\.com\/maps\/dir/);
      await page.getByTestId('enlace-campo-partido').click();
      await expect(page.getByTestId('paginaCampo'), 'El enlace abre la ficha del campo').toBeVisible();
    });

    await test.step('próximo partido muestra el campo asignado cuando hay temporada actual', async () => {
      const siguientes = await page.request.get('/api/partidos?filter=next');
      if (!siguientes.ok()) return;
      const payload = await siguientes.json() as { data?: { id: number; campo_id?: number | null }[] };
      const actual = payload.data?.[0];
      if (actual?.id) {
        partidoExistenteId = actual.id;
        campoPrevio = actual.campo_id ?? null;
        const asignar = await page.request.patch('/api/partidos', {
          data: { id: partidoExistenteId, campo_id: campoId },
        });
        expect(asignar.ok(), 'El admin asigna el campo al próximo partido').toBeTruthy();
      } else {
        partidoFuturoId = await crearPartidoConCampo(page, fechaFuturaUnica(), campoId);
      }

      await irA(page, `/g/${SLUG}/proximoPartido`);
      await expect(page.getByTestId('fila-campo-partido'), 'Próximo partido muestra la fila del campo').toBeVisible();
      await expect(page.getByTestId('nombre-campo-partido'), 'La fila nombra el campo creado').toHaveText(nombreCampo);
    });
  } finally {
    if (partidoPasadoId) await borrarFila('partidos', partidoPasadoId);
    if (partidoFuturoId) await borrarFila('partidos', partidoFuturoId);
    if (partidoExistenteId && campoPrevio !== undefined) {
      await page.request.patch('/api/partidos', {
        data: { id: partidoExistenteId, campo_id: campoPrevio },
      }).catch(() => undefined);
    }
    if (campoId) {
      await page.request.patch('/api/grupos/configuracion', {
        data: { seccion: 'campo', campo_defecto_id: null },
      }).catch(() => undefined);
      await borrarFila('campos', campoId);
    }
  }
});

test('un enlace de Maps sin ubicación no se guarda y la ficha pide añadirla', async ({ page }) => {
  const marca = Date.now().toString(36);
  const nombreCampo = `Campo hueco ${marca}`;
  let campoId = 0;

  await aplicarSesion(page, process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);

  try {
    await test.step('el formulario avisa si el enlace no es de Maps', async () => {
      await irA(page, `/g/${SLUG}/configuracion`);
      await expect(page.getByTestId('paginaConfiguracion'), 'La configuración carga').toBeVisible();
      await page.getByTestId('configNuevoCampo-nombre').fill(nombreCampo);
      await page.getByTestId('configNuevoCampo-maps').fill('https://example.com/no-es-maps');
      await expect(page.getByTestId('configNuevoCampo-ubicacion-error'), 'Un host ajeno muestra el aviso de ubicación').toBeVisible();
      await page.getByTestId('configNuevoCampo-guardar').click();
      await expect(page.getByTestId('listaCamposConfig'), 'El campo inválido no entra en la lista').not.toContainText(nombreCampo);
    });

    await test.step('sin enlace la ficha muestra el hueco de ubicación', async () => {
      const alta = await page.request.post('/api/campos', {
        data: { nombre: nombreCampo, notas: 'Sin mapa' },
      });
      expect(alta.ok(), 'Se puede crear un campo sin enlace de Maps').toBeTruthy();
      const payload = await alta.json() as { data?: { id: number; lat: number | null; lng: number | null } };
      campoId = Number(payload.data?.id);
      expect(campoId, 'El campo sin ubicación tiene id').toBeGreaterThan(0);
      expect(payload.data?.lat, 'Sin enlace no se inventan coordenadas').toBeNull();
      expect(payload.data?.lng, 'Sin enlace no se inventan coordenadas').toBeNull();

      const campo = new CampoPage(page);
      await campo.goto(SLUG, campoId);
      await campo.isReady();
      await expect(campo.hueco, 'Sin coordenadas aparece el hueco del mapa').toBeVisible();
      await expect(campo.sinUbicacion, 'El hueco pide añadir la ubicación').toHaveText('Añade la ubicación');
      await expect(campo.iframe, 'No se pinta un mapa equivocado').toHaveCount(0);
    });
  } finally {
    if (campoId) await borrarFila('campos', campoId);
  }
});

test('un jugador ve el campo y no lo edita', async ({ page }) => {
  const marca = Date.now().toString(36);
  const nombreCampo = `Campo jugador ${marca}`;
  let campoId = 0;

  await aplicarSesion(page, process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
  campoId = await crearCampoApi(page, nombreCampo);

  try {
    const jugador = cuentaJugadorSinAdmin();
    await aplicarSesion(page, jugador.email, jugador.password);
    const campo = new CampoPage(page);
    await campo.goto(SLUG, campoId);
    await campo.isReady();
    await expect(campo.nombre, 'El miembro lee el nombre creado').toHaveText(nombreCampo);
    await expect(campo.editar, 'Un jugador no edita el campo').toHaveCount(0);

    const escritura = await page.request.post('/api/campos', {
      data: { nombre: `Intruso ${marca}` },
    });
    expect(escritura.status(), 'Un jugador no crea campos').toBe(403);
  } finally {
    if (campoId) await borrarFila('campos', campoId);
  }
});

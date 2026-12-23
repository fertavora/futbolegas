import { expect, test, type Page } from '@playwright/test';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { aplicarSesion } from './helpers/sesionNavegador';
import { cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import { borrarFila, crearPartidoDePrueba } from './helpers/partidoDePrueba';
import { irA } from './helpers/irA';
import { CampoPage } from './pageobjects';

const SLUG = 'ex-compis-uni';

function fechaFuturaUnica(): string {
  const ahora = nowInLeagueTimezone();
  const base = new Date(`${ahora.slice(0, 10)}T12:00:00`);
  base.setDate(base.getDate() + 21);
  const pad = (n: number) => String(n).padStart(2, '0');
  const segundos = Date.now() % 50;
  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}T18:${pad(segundos)}:00`;
}

async function crearCampoApi(page: Page, nombre: string, direccion: string) {
  const alta = await page.request.post('/api/campos', {
    data: {
      nombre,
      direccion,
      notas: 'Césped artificial',
      google_maps_url: 'https://www.google.com/maps/@40.4168,-3.7038,16z',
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
  const direccion = `Calle Prueba ${marca}`;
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
      await page.getByTestId('configNuevoCampo-nombre').fill(nombreCampo);
      await page.getByTestId('configNuevoCampo-direccion').fill(direccion);
      await page.getByTestId('configNuevoCampo-notas').fill('Césped artificial');
      await page.getByTestId('configNuevoCampo-maps').fill('https://www.google.com/maps/@40.4168,-3.7038,16z');
      await page.getByTestId('configNuevoCampo-guardar').click();
      await expect(page.getByTestId('listaCamposConfig'), 'El campo creado aparece en la lista').toContainText(nombreCampo);

      const lista = await page.request.get('/api/campos');
      expect(lista.ok(), 'La API lista los campos del grupo').toBeTruthy();
      const payload = await lista.json() as { data?: { id: number; nombre: string }[] };
      const creado = (payload.data ?? []).find((campo) => campo.nombre === nombreCampo);
      expect(creado, 'El campo creado por el test está en la API').toBeTruthy();
      campoId = creado!.id;

      await page.getByTestId('configCampoDefecto').selectOption(String(campoId));
      await page.getByTestId('guardarCampoDefecto').click();
    });

    await test.step('próximo partido muestra el campo asignado', async () => {
      const siguientes = await page.request.get('/api/partidos?filter=next');
      expect(siguientes.ok(), 'El próximo partido responde').toBeTruthy();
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
        const alta = await page.request.post('/api/partidos', {
          data: { date: fechaFuturaUnica(), campo_id: campoId },
        });
        expect(alta.ok(), 'Se programa un partido futuro con el campo').toBeTruthy();
        const creado = await alta.json() as { id: number }[];
        partidoFuturoId = creado[0]?.id ?? 0;
        expect(partidoFuturoId, 'El partido futuro tiene id').toBeGreaterThan(0);
      }

      await irA(page, `/g/${SLUG}/proximoPartido`);
      await expect(page.getByTestId('fila-campo-partido'), 'Próximo partido muestra la fila del campo').toBeVisible();
      await expect(page.getByTestId('nombre-campo-partido'), 'La fila nombra el campo creado').toHaveText(nombreCampo);
      await expect(page.getByTestId('como-llegar-partido'), 'Hay un enlace Cómo llegar').toHaveAttribute('href', /google\.com\/maps\/dir/);
    });

    await test.step('el detalle del partido abre la página del campo', async () => {
      const partido = await crearPartidoDePrueba(page);
      partidoPasadoId = partido.id;
      const asignar = await page.request.patch('/api/partidos', {
        data: { id: partidoPasadoId, campo_id: campoId },
      });
      expect(asignar.ok(), 'El admin asigna el campo al partido de detalle').toBeTruthy();

      await irA(page, `/g/${SLUG}/partidoDetalle/${partidoPasadoId}`);
      await expect(page.getByTestId('partido-detalle'), 'El detalle carga').toBeVisible();
      await expect(page.getByTestId('fila-campo-partido'), 'El detalle muestra la fila del campo').toBeVisible();
      await expect(page.getByTestId('nombre-campo-partido'), 'El detalle nombra el campo creado').toHaveText(nombreCampo);
      await page.getByTestId('enlace-campo-partido').click();
    });

    await test.step('la página del campo enseña mapa, copiar y cómo llegar', async () => {
      const campo = new CampoPage(page);
      await campo.isReady();
      await expect(campo.nombre, 'El título es el nombre creado').toHaveText(nombreCampo);
      await expect(campo.direccion, 'La dirección es la del test').toHaveText(direccion);
      await expect(campo.mapa, 'El mapa ocupa un bloque 16:9').toBeVisible();
      await expect(campo.iframe, 'El iframe del mapa tiene src de embed').toHaveAttribute('src', /output=embed/);
      await expect(campo.iframe, 'El embed no pide API key').not.toHaveAttribute('src', /[?&]key=/);
      const href = await campo.comoLlegar.getAttribute('href');
      expect(href, 'Cómo llegar abre indicaciones de Google Maps').toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=/);
      await campo.copiar.click();
      await expect(page.getByText('Enlace copiado'), 'Copiar dirección usa el toast de copiar enlace').toBeVisible();
      await expect(campo.notas, 'Las notas prácticas se muestran').toHaveText('Césped artificial');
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

test('un jugador ve el campo y no lo edita', async ({ page }) => {
  const marca = Date.now().toString(36);
  const nombreCampo = `Campo jugador ${marca}`;
  let campoId = 0;

  await aplicarSesion(page, process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
  campoId = await crearCampoApi(page, nombreCampo, `Calle ${marca}`);

  try {
    const jugador = cuentaJugadorSinAdmin();
    await aplicarSesion(page, jugador.email, jugador.password);
    const campo = new CampoPage(page);
    await campo.goto(SLUG, campoId);
    await campo.isReady();
    await expect(campo.nombre, 'El miembro lee el nombre creado').toHaveText(nombreCampo);
    await expect(campo.editar, 'Un jugador no edita el campo').toHaveCount(0);

    const escritura = await page.request.post('/api/campos', {
      data: { nombre: `Intruso ${marca}`, direccion: 'No' },
    });
    expect(escritura.status(), 'Un jugador no crea campos').toBe(403);
  } finally {
    if (campoId) await borrarFila('campos', campoId);
  }
});

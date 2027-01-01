import { expect, test } from '@playwright/test';
import { cuentaJugadorPrincipal, cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import { aplicarSesion } from './helpers/sesionNavegador';
import { irA } from './helpers/irA';
import { TemporadasPage } from './pageobjects/TemporadasPage';
import { AVISO_PARTIDO_PENDIENTE, nombreTemporadaPorDefecto } from '@/lib/temporadas';
import { nowInLeagueTimezone } from '@/lib/dateUtils';

async function crearGrupo(page: import('@playwright/test').Page, nombre: string) {
  const alta = await page.request.post('/api/grupos', {
    data: {
      nombre,
      cupo_titulares: 16,
      camisetas: [
        { nombre: 'Negro', color: '#18181B' },
        { nombre: 'Blanco', color: '#FFFFFF' },
      ],
      dia_semana: 'martes',
      hora_habitual: '21:30',
    },
  });
  expect(alta.ok(), 'Se crea el grupo de la prueba').toBeTruthy();
  const creado = await alta.json() as { slug?: string };
  expect(creado.slug, 'El grupo nuevo tiene slug').toBeTruthy();
  return { slug: creado.slug!, nombre };
}

test('el admin gestiona temporadas desde Administración', async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  await aplicarSesion(page, admin.email, admin.password);
  const grupo = await crearGrupo(page, `Temps ${Date.now().toString(36)}`);
  const slug = grupo.slug;
  const temporadas = new TemporadasPage(page);
  const nombreRenombrado = `Copa ${Date.now().toString(36)}`;

  await test.step('Administración enlaza a Temporadas y Configuración redirige', async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await irA(page, `/g/${slug}/administracion`);
    await expect(page.getByTestId('filaAdminTemporadas'), 'Administración enlaza Temporadas').toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('filaAdminInvitaciones'), 'Administración enlaza Invitaciones').toBeVisible();
    await expect(page.getByTestId('filaAdminObjeciones'), 'Administración enlaza Objeciones').toBeVisible();
    await expect(page.getByTestId('linkTemporadas'), 'El menú lateral tiene Temporadas').toBeVisible();
    await expect(page.getByTestId('linkAdministracion'), 'El menú lateral tiene Administración').toBeVisible();

    await irA(page, `/g/${slug}/configuracion`);
    await expect(page, 'La ruta antigua de configuración redirige a Administración').toHaveURL(new RegExp(`/g/${slug}/administracion$`));
    await expect(page.getByTestId('filaAdminAdmins'), 'Administradores quedan en su fila').toBeVisible({ timeout: 20000 });
    await page.getByTestId('filaAdminTemporadas').click();
    await temporadas.isReady();
    await expect(page.getByTestId('volverAdministracion'), 'Temporadas vuelve a Administración').toBeVisible();
  });

  await test.step('la temporada inicial está activa y el alta sugiere el nombre por defecto', async () => {
    await expect(temporadas.lista.locator('[data-testid^="badgeTemporada-"]'), 'Hay un badge de estado').toHaveCount(1);
    await expect(temporadas.lista.locator('[data-testid^="badgeTemporada-"]'), 'La temporada inicial está activa').toHaveText('Activa');
    await expect(temporadas.lista.locator('[data-testid^="fechasTemporada-"]'), 'La activa muestra solo la fecha de inicio').toHaveText(/^Desde el \d{2}\/\d{2}\/\d{4}$/);
    await expect(temporadas.nombreNueva, 'El formulario sugiere el nombre por defecto').toHaveValue(nombreTemporadaPorDefecto());
    await expect(temporadas.botonesAbrir, 'El admin ve un solo botón para abrir temporada').toHaveCount(1);
    await expect(temporadas.abrirAviso, 'El aviso no duplica el botón de abrir').toHaveCount(0);
    await expect(page.locator('[data-testid^="cerrarTemporada-"]'), 'La temporada activa se puede cerrar').toHaveCount(1);

    const listado = await page.request.get('/api/admin/temporadas', {
      headers: { 'x-grupo-slug': slug },
    });
    expect(listado.ok(), 'La API de admin lista las temporadas').toBeTruthy();
    const payload = await listado.json() as { data?: { fecha_inicio?: unknown; fecha_fin?: unknown }[] };
    const fila = payload.data?.[0];
    expect(typeof fila?.fecha_inicio, 'La API ya devuelve fecha_inicio').toBe('string');
    expect(fila?.fecha_fin == null || typeof fila.fecha_fin === 'string', 'La API ya devuelve fecha_fin').toBeTruthy();
  });

  await test.step('renombrar actualiza el nombre creado en el test', async () => {
    await page.locator('[data-testid^="renombrarTemporada-"]').click();
    await page.locator('[data-testid^="inputRenombrarTemporada-"]').fill(nombreRenombrado);
    await page.locator('[data-testid^="guardarNombreTemporada-"]').click();
    await expect(temporadas.lista.getByText(nombreRenombrado), 'El nombre nuevo aparece en la lista').toBeVisible();
  });

  await test.step('abrir otra temporada pide confirmación y deja una sola activa', async () => {
    const siguiente = `Nueva ${Date.now().toString(36)}`;
    await temporadas.nombreNueva.fill(siguiente);
    await temporadas.abrir.click();
    await expect(temporadas.dialogo, 'Pide confirmar el cierre de la anterior').toBeVisible();
    await temporadas.confirmar.click();
    await expect(temporadas.lista.getByText(siguiente), 'La temporada nueva aparece').toBeVisible();
    await expect(temporadas.lista.locator('[data-testid^="badgeTemporada-"]').filter({ hasText: 'Activa' }), 'Solo queda una temporada activa').toHaveCount(1);
    await expect(temporadas.lista.locator('[data-testid^="badgeTemporada-"]').filter({ hasText: 'Cerrada' }), 'La anterior queda cerrada').toHaveCount(1);
    await expect(temporadas.lista.locator('[data-testid^="badgeTemporada-"]').first(), 'La activa aparece la primera').toHaveText('Activa');
    await expect(temporadas.lista.locator('li').first().locator('[data-testid^="fechasTemporada-"]'), 'La activa muestra Desde el y la fecha de inicio').toHaveText(/^Desde el \d{2}\/\d{2}\/\d{4}$/);
    await expect(temporadas.lista.locator('li').nth(1).locator('[data-testid^="fechasTemporada-"]'), 'La cerrada muestra el rango de fechas').toHaveText(/^\d{2}\/\d{2}\/\d{4} – \d{2}\/\d{2}\/\d{4}$/);
    await expect(page.locator('[data-testid^="cerrarTemporada-"]'), 'Solo la activa muestra Cerrar').toHaveCount(1);
  });

  await test.step('un partido pendiente impide cerrar la temporada', async () => {
    const hoy = nowInLeagueTimezone();
    const fecha = `${hoy.slice(0, 10)}T21:${String(Date.now() % 60).padStart(2, '0')}:${String(Date.now() % 50).padStart(2, '0')}`;
    const alta = await page.request.post('/api/partidos', {
      headers: { 'x-grupo-slug': slug },
      data: { date: fecha },
    });
    expect(alta.ok(), `Se crea un partido pendiente (${alta.status()})`).toBeTruthy();
    const creado = await alta.json() as { id: number }[];
    const partidoId = creado[0]?.id;
    expect(partidoId, 'El partido pendiente tiene id').toBeTruthy();

    await page.locator('[data-testid^="cerrarTemporada-"]').click();
    await temporadas.confirmar.click();
    await expect(temporadas.error, 'Avisa del partido pendiente').toHaveText(AVISO_PARTIDO_PENDIENTE);

    const borrar = await page.request.delete(`/api/partidos/${partidoId}`, {
      headers: { 'x-grupo-slug': slug },
    });
    expect(borrar.ok(), 'Se cancela el partido pendiente').toBeTruthy();
  });

  await test.step('cerrar pide confirmación y deja el aviso para abrir otra', async () => {
    await temporadas.goto(slug);
    await temporadas.isReady();
    await page.locator('[data-testid^="cerrarTemporada-"]').click();
    await expect(temporadas.dialogo, 'Cerrar pide confirmación').toBeVisible();
    await temporadas.confirmar.click();
    await expect(temporadas.avisoSinActiva, 'Sin temporada activa aparece el aviso').toBeVisible();
    await expect(temporadas.abrirAviso, 'El aviso ya no duplica Abrir temporada').toHaveCount(0);
    await expect(temporadas.botonesAbrir, 'Sigue habiendo un solo botón Abrir temporada').toHaveCount(1);
    await expect(temporadas.nombreNueva, 'El formulario conserva el nombre propuesto').toHaveValue(nombreTemporadaPorDefecto());
    await expect(page.locator('[data-testid^="cerrarTemporada-"]'), 'Las cerradas no muestran Cerrar').toHaveCount(0);
    await expect(temporadas.lista.locator('[data-testid^="badgeTemporada-"]').filter({ hasText: 'Cerrada' }), 'Todas las temporadas quedan cerradas').toHaveCount(2);
    await expect(temporadas.lista.locator('[data-testid^="fechasTemporada-"]').nth(0), 'La primera cerrada muestra el rango').toHaveText(/^\d{2}\/\d{2}\/\d{4} – \d{2}\/\d{2}\/\d{4}$/);
    await expect(temporadas.lista.locator('[data-testid^="fechasTemporada-"]').nth(1), 'La segunda cerrada muestra el rango').toHaveText(/^\d{2}\/\d{2}\/\d{4} – \d{2}\/\d{2}\/\d{4}$/);
  });

  await test.step('el grupo de la prueba se archiva al terminar', async () => {
    const archivo = await page.request.patch('/api/grupos/configuracion', {
      headers: { 'x-grupo-slug': slug },
      data: { seccion: 'archivar', confirmacion: grupo.nombre },
    });
    expect(archivo.ok(), 'El grupo de la prueba queda archivado').toBeTruthy();
  });
});

test('un jugador consulta Temporadas en solo lectura', async ({ page }) => {
  const jugador = cuentaJugadorSinAdmin();
  await aplicarSesion(page, jugador.email, jugador.password);
  const temporadas = new TemporadasPage(page);
  const grupos = await page.request.get('/api/grupos');
  expect(grupos.ok(), 'El jugador lista sus grupos').toBeTruthy();
  const payload = await grupos.json() as { data?: { slug?: string; rol?: string }[] };
  const membresia = payload.data?.find((grupo) => grupo.rol === 'jugador' && typeof grupo.slug === 'string');
  expect(membresia?.slug, 'El jugador pertenece a un grupo como no admin').toBeTruthy();
  const slug = membresia!.slug!;

  await test.step('la lectura de miembro funciona y la de admin sigue cerrada', async () => {
    const adminApi = await page.request.get('/api/admin/temporadas', {
      headers: { 'x-grupo-slug': slug },
    });
    expect(adminApi.status(), 'Un jugador no usa la API de admin').toBe(403);
    const lectura = await page.request.get('/api/temporadas?todas=1', {
      headers: { 'x-grupo-slug': slug },
    });
    expect(lectura.ok(), 'Un miembro lista las temporadas del grupo').toBeTruthy();
    const lista = await lectura.json() as { data?: unknown[] };
    expect(Array.isArray(lista.data), 'La lectura de miembro devuelve temporadas').toBeTruthy();
  });

  await test.step('ve la lista y la nota, sin edición ni aviso de permiso', async () => {
    await temporadas.goto(slug);
    await temporadas.isReady();
    await expect(temporadas.lista.locator('li'), 'La lista de temporadas tiene filas').not.toHaveCount(0);
    await expect(temporadas.lista.locator('[data-testid^="badgeTemporada-"]').first(), 'Cada temporada muestra su estado').toBeVisible();
    await expect(temporadas.lista.locator('[data-testid^="fechasTemporada-"]').first(), 'Cada temporada muestra sus fechas').toBeVisible();
    await expect(temporadas.notaSoloLectura, 'Aparece la nota de solo lectura').toBeVisible();
    await expect(page.getByTestId('abrirTemporada'), 'No hay botón para abrir temporada').toHaveCount(0);
    await expect(page.getByTestId('abrirTemporadaAviso'), 'El aviso no ofrece abrir temporada').toHaveCount(0);
    await expect(page.getByTestId('nombreNuevaTemporada'), 'No hay formulario de alta').toHaveCount(0);
    await expect(page.locator('[data-testid^="cerrarTemporada-"]'), 'No hay botón Cerrar').toHaveCount(0);
    await expect(page.locator('[data-testid^="renombrarTemporada-"]'), 'No hay botón Renombrar').toHaveCount(0);
    await expect(page.getByTestId('temporadasError'), 'No aparece el error de permiso').toHaveCount(0);
    await expect(page.getByText('No tienes permiso'), 'No aparece el texto de permiso').toHaveCount(0);
  });

  await test.step('el menú no ofrece pantallas de gestión', async () => {
    await page.getByTestId('botonCuenta').click();
    await expect(page.getByTestId('menuAdministracion'), 'Un no admin no ve Administración').toHaveCount(0);
    await expect(page.getByTestId('linkTemporadas'), 'Un no admin no ve Temporadas en el menú').toHaveCount(0);
    await expect(page.getByTestId('linkAdministracion'), 'Un no admin no ve Administración en el menú').toHaveCount(0);
  });

  await test.step('configuración e invitaciones siguen cerradas', async () => {
    await irA(page, `/g/${slug}/configuracion`);
    await expect(page.getByTestId('paginaAdministracion'), 'Administración no se muestra').toHaveCount(0);
    await expect(page, 'El no admin vuelve a su perfil').toHaveURL(/\/mi-perfil/);
    await irA(page, `/g/${slug}/administracion/invitaciones`);
    await expect(page.getByTestId('paginaInvitaciones'), 'Invitaciones no se muestra').toHaveCount(0);
    await expect(page, 'Invitaciones redirige al perfil').toHaveURL(/\/mi-perfil/);
  });
});

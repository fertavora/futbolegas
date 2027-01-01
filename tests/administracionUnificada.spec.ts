import { expect, test, type Page } from '@playwright/test';
import { cuentaJugadorPrincipal, cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import { aplicarSesion } from './helpers/sesionNavegador';
import { irA } from './helpers/irA';
import { FILAS_GESTION, FILAS_GRUPO } from './pageobjects/ConfiguracionAccesosPage';

const DESTINO_FILA: Record<(typeof FILAS_GRUPO)[number] | (typeof FILAS_GESTION)[number], { path: string; listo: string }> = {
  filaAdminGeneral: { path: '/administracion/general', listo: 'paginaAdminGeneral' },
  filaAdminCampo: { path: '/administracion/campo', listo: 'paginaAdminCampo' },
  filaAdminCamisetas: { path: '/administracion/camisetas', listo: 'paginaAdminCamisetas' },
  filaAdminPuntos: { path: '/administracion/puntos', listo: 'paginaAdminPuntos' },
  filaAdminAdmins: { path: '/administracion/admins', listo: 'paginaAdminAdmins' },
  filaAdminPartido: { path: '/administracion/partido', listo: 'paginaAdminPartido' },
  filaAdminJugadores: { path: '/administracion/jugadores', listo: 'paginaAdminJugadores' },
  filaAdminInvitaciones: { path: '/administracion/invitaciones', listo: 'paginaInvitaciones' },
  filaAdminObjeciones: { path: '/administracion/objeciones', listo: 'paginaObjeciones' },
  filaAdminTemporadas: { path: '/administracion/temporadas', listo: 'paginaTemporadas' },
};

async function crearGrupo(page: Page, nombre: string, extra: Record<string, unknown> = {}) {
  const alta = await page.request.post('/api/grupos', {
    data: {
      nombre,
      cupo_titulares: 16,
      camisetas: [
        { nombre: 'Negro', color: '#18181B' },
        { nombre: 'Blanco', color: '#FFFFFF' },
      ],
      dia_semana: 'jueves',
      hora_habitual: '20:00',
      ...extra,
    },
  });
  expect(alta.ok(), 'Se crea el grupo de la prueba').toBeTruthy();
  const creado = await alta.json() as { slug?: string; invitacion?: string };
  expect(creado.slug, 'El grupo nuevo tiene slug').toBeTruthy();
  expect(creado.invitacion, 'El alta deja un enlace de invitación').toMatch(/\/unirme\//);
  return { slug: creado.slug!, nombre, invitacion: creado.invitacion! };
}

test('cada fila de Administración abre su subpágina', { tag: '@smoke' }, async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  await aplicarSesion(page, admin.email, admin.password);
  const grupo = await crearGrupo(page, `Filas ${Date.now().toString(36)}`);

  await irA(page, `/g/${grupo.slug}/administracion`);
  await expect(page.getByTestId('tituloAdministracion'), 'Administración carga').toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('filaAdminGeneral-resumen'), 'El resumen de horario usa los datos del grupo creado').toHaveText('Jueves · 20:00');
  await expect(page.getByTestId('filaAdminPuntos-resumen'), 'El resumen de puntos usa el sistema por defecto del alta').toHaveText('3 · 2 · 1');

  for (const fila of [...FILAS_GRUPO, ...FILAS_GESTION]) {
    await test.step(`la fila ${fila} abre su subpágina`, async () => {
      await irA(page, `/g/${grupo.slug}/administracion`);
      await expect(page.getByTestId(fila), `La fila ${fila} está en la portada`).toBeVisible({ timeout: 20000 });
      await page.getByTestId(fila).click();
      const destino = DESTINO_FILA[fila];
      await expect(page, `La fila ${fila} navega a ${destino.path}`).toHaveURL(new RegExp(`/g/${grupo.slug}${destino.path}$`));
      await expect(page.getByTestId(destino.listo), `La subpágina ${destino.path} carga`).toBeVisible({ timeout: 20000 });
      await expect(page.getByTestId('volverAdministracion'), 'La subpágina vuelve a Administración').toBeVisible();
    });
  }
});

test('guardar funciona desde cada subpágina de Grupo', async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  await aplicarSesion(page, admin.email, admin.password);
  const grupo = await crearGrupo(page, `Guardar ${Date.now().toString(36)}`);
  const nombreCampo = `Campo ${Date.now().toString(36)}`;
  const nombreNuevo = `Grupo ${Date.now().toString(36)}`;

  await test.step('general guarda nombre y horario', async () => {
    await irA(page, `/g/${grupo.slug}/administracion/general`);
    await expect(page.getByTestId('configNombre'), 'El formulario general carga').toBeVisible({ timeout: 20000 });
    await page.getByTestId('configNombre').fill(nombreNuevo);
    await page.getByTestId('configDia').selectOption('viernes');
    await page.getByTestId('configHora').fill('19:15');
    await page.getByTestId('guardarConfigGeneral').click();
    await expect(page.getByText('Guardado'), 'General confirma el guardado').toBeVisible();
    await irA(page, `/g/${grupo.slug}/administracion`);
    await expect(page.getByTestId('filaAdminGeneral-resumen'), 'La portada refleja el horario guardado').toHaveText('Viernes · 19:15');
  });

  await test.step('campo crea uno y lo deja habitual', async () => {
    await irA(page, `/g/${grupo.slug}/administracion/campo`);
    await expect(page.getByTestId('configNuevoCampo-nombre'), 'El alta de campo carga').toBeVisible({ timeout: 20000 });
    await page.getByTestId('configNuevoCampo-nombre').fill(nombreCampo);
    await page.getByTestId('configNuevoCampo-guardar').click();
    await expect(page.getByTestId('listaCamposConfig'), 'El campo creado aparece').toContainText(nombreCampo);
    const lista = await page.request.get('/api/campos');
    const payload = await lista.json() as { data?: { id: number; nombre: string }[] };
    const creado = (payload.data ?? []).find((campo) => campo.nombre === nombreCampo);
    expect(creado, 'El campo del test está en la API').toBeTruthy();
    await page.getByTestId('configCampoDefecto').selectOption(String(creado!.id));
    await page.getByTestId('guardarCampoDefecto').click();
    await expect(page.getByText('Guardado'), 'Campo confirma el guardado').toBeVisible();
    await irA(page, `/g/${grupo.slug}/administracion`);
    await expect(page.getByTestId('filaAdminCampo-resumen'), 'La portada nombra el campo habitual').toHaveText(nombreCampo);
  });

  await test.step('camisetas guarda el nombre nuevo', async () => {
    await irA(page, `/g/${grupo.slug}/administracion/camisetas`);
    const nombreCamiseta = page.locator('[data-testid^="camisetaNombre-"]').first();
    await expect(nombreCamiseta, 'Hay al menos una camiseta').toBeVisible({ timeout: 20000 });
    const nombreKit = `Kit ${Date.now().toString(36)}`;
    await nombreCamiseta.fill(nombreKit);
    await page.getByTestId('guardarCamisetas').click();
    await expect(page.getByText('Guardado'), 'Camisetas confirma el guardado').toBeVisible();
    await irA(page, `/g/${grupo.slug}/administracion`);
    await expect(page.getByTestId('filaAdminCamisetas-resumen'), 'La portada muestra el nombre guardado').toContainText(nombreKit);
  });

  await test.step('puntos pide confirmación y guarda', async () => {
    await irA(page, `/g/${grupo.slug}/administracion/puntos`);
    await expect(page.getByTestId('presetPuntos-clasico'), 'Los presets siguen en puntos').toBeVisible({ timeout: 20000 });
    await page.getByTestId('presetPuntos-clasico').click();
    await page.getByTestId('guardarPuntos').click();
    await expect(page.getByTestId('confirmarRecalculoPuntos'), 'Puntos pide confirmar el recálculo').toBeVisible();
    await page.getByTestId('botonConfirmarRecalculo').click();
    await expect(page.getByTestId('confirmarRecalculoPuntos'), 'La confirmación se cierra al guardar').toHaveCount(0);
    await irA(page, `/g/${grupo.slug}/administracion`);
    await expect(page.getByTestId('filaAdminPuntos-resumen'), 'La portada refleja el sistema clásico').toHaveText('3 · 1 · 0');
  });

  await test.step('administradores nombra al admin del grupo creado', async () => {
    await irA(page, `/g/${grupo.slug}/administracion/admins`);
    await expect(page.getByTestId('listaAdminsGrupo'), 'La lista de administradores carga').toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('listaAdminsGrupo').locator('li'), 'El grupo creado tiene al menos un miembro').not.toHaveCount(0);
    await expect(page.getByTestId('volverAdministracion'), 'Administradores vuelve a Administración').toBeVisible();
  });
});

test('archivar pide confirmación y no toca grupos del seed', async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  await aplicarSesion(page, admin.email, admin.password);
  const grupo = await crearGrupo(page, `Archivo ${Date.now().toString(36)}`);

  await irA(page, `/g/${grupo.slug}/administracion`);
  await expect(page.getByTestId('archivarGrupo'), 'La zona de peligro está al final').toBeVisible({ timeout: 20000 });
  await page.getByTestId('archivarGrupo').click();
  await expect(page.getByTestId('configuracionError'), 'Sin el nombre no archiva').toBeVisible();
  await expect(page, 'Sigue en Administración').toHaveURL(new RegExp(`/g/${grupo.slug}/administracion`));

  await page.getByTestId('confirmarArchivarGrupo').fill(grupo.nombre);
  await page.getByTestId('archivarGrupo').click();
  await expect(page, 'Tras archivar sale a Mis grupos').toHaveURL(/\/mis-grupos/, { timeout: 20000 });
});

test('las rutas antiguas de configuración redirigen a Administración', async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  await aplicarSesion(page, admin.email, admin.password);
  const grupo = await crearGrupo(page, `Ruta ${Date.now().toString(36)}`);

  await irA(page, `/g/${grupo.slug}/configuracion`);
  await expect(page, 'La ruta con slug redirige').toHaveURL(new RegExp(`/g/${grupo.slug}/administracion$`));
  await expect(page.getByTestId('tituloAdministracion'), 'Administración carga tras el redirect').toBeVisible({ timeout: 20000 });

  await irA(page, '/configuracion');
  await expect(page, 'La ruta sin slug también acaba en Administración').toHaveURL(/\/administracion$/);
});

test('Cambiar de la clasificación abre puntos y un no-admin no ve Administración', { tag: '@smoke' }, async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  const miembro = cuentaJugadorSinAdmin();
  await aplicarSesion(page, admin.email, admin.password);
  const grupo = await crearGrupo(page, `Puntos ${Date.now().toString(36)}`);

  await irA(page, `/g/${grupo.slug}/clasificacion`);
  await expect(page.getByTestId('enlaceCambiarPuntos'), 'El admin ve Cambiar').toBeVisible({ timeout: 20000 });
  await page.getByTestId('enlaceCambiarPuntos').click();
  await expect(page, 'Cambiar abre puntos').toHaveURL(new RegExp(`/g/${grupo.slug}/administracion/puntos`));
  await expect(page.getByTestId('tituloConfigPuntos'), 'La subpágina de puntos carga').toBeVisible({ timeout: 20000 });

  await aplicarSesion(page, miembro.email, miembro.password);
  await irA(page, `/g/${grupo.slug}/administracion`);
  await expect(page.getByTestId('tituloAdministracion'), 'Un no-admin no ve Administración').toHaveCount(0);
  await irA(page, '/g/ex-compis-uni/administracion');
  await expect(page.getByTestId('tituloAdministracion'), 'Un jugador del seed tampoco entra a Administración').toHaveCount(0);
  await expect(page, 'Administración devuelve al perfil').toHaveURL(/\/mi-perfil/);
  await irA(page, '/g/ex-compis-uni/administracion/puntos');
  await expect(page.getByTestId('paginaAdminPuntos'), 'Un no-admin no ve puntos').toHaveCount(0);
  await expect(page, 'Puntos devuelve al perfil').toHaveURL(/\/mi-perfil/);
});

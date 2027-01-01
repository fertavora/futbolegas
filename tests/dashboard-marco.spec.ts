import { expect, test, type Page } from '@playwright/test';
import { DashboardPage } from './pageobjects';
import { aplicarSesion } from './helpers/sesionNavegador';
import { cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import { rutaGrupo } from './helpers/grupoPrueba';

const ENLACES = [
  { nombre: 'Resumen', href: rutaGrupo('/'), listo: 'resumen' },
  { nombre: 'Próximo partido', href: rutaGrupo('/proximoPartido'), listo: 'proximo-partido' },
  { nombre: 'Partidos', href: rutaGrupo('/partidos'), listo: 'season-selector' },
  { nombre: 'Clasificación', href: rutaGrupo('/clasificacion'), listo: 'clasificacionTable' },
  { nombre: 'Plantilla', href: rutaGrupo('/jugadores'), listo: 'plantilla-heading' },
] as const;

function credencialesAdmin() {
  return {
    email: process.env.TEST_USER_EMAIL || 'admin@futbolegas.com',
    password: process.env.TEST_USER_PASSWORD || 'password123',
  };
}

async function entrarJugador(page: Page) {
  const cuenta = cuentaJugadorSinAdmin();
  await aplicarSesion(page, cuenta.email, cuenta.password);
}

async function marco(page: Page) {
  const dashboard = new DashboardPage(page);
  await dashboard.goto();
  await dashboard.isReady();
  return dashboard;
}

test('el marco de escritorio sustituye a la barra inferior desde lg', { tag: '@smoke' }, async ({ page }) => {
  await entrarJugador(page);
  const dashboard = await marco(page);

  await test.step('a 1280 px se ve el menú de 240 px y no la barra inferior', async () => {
    await expect(dashboard.menu, 'El menú lateral está visible').toBeVisible();
    const caja = await dashboard.menu.boundingBox();
    expect(caja?.width, 'El menú mide 240 px').toBe(240);
    await expect(dashboard.barraInferior, 'La barra inferior no se ve').toBeHidden();
    await expect(dashboard.navPrincipal, 'El menú principal tiene nombre accesible').toBeVisible();
  });

  await test.step('la cuenta sigue arriba a la derecha del contenido', async () => {
    const menu = await dashboard.menu.boundingBox();
    const cuenta = await dashboard.cuenta.boundingBox();
    const viewport = page.viewportSize();
    expect(menu && cuenta && viewport, 'Hay caja del menú, de la cuenta y viewport').toBeTruthy();
    expect(cuenta!.x, 'La cuenta queda a la derecha del menú').toBeGreaterThan(menu!.x + menu!.width);
    expect(cuenta!.y, 'La cuenta queda en la franja superior').toBeLessThan(80);
    expect(cuenta!.x + cuenta!.width, 'La cuenta llega al borde derecho').toBeGreaterThan(viewport!.width - 32);
  });

  await test.step('un jugador ve las cinco secciones y no Administración', async () => {
    await expect(dashboard.cuenta, 'La ficha de jugador no es admin').toHaveAttribute('data-es-admin', 'false');
    const nombres = await dashboard.navPrincipal.getByRole('link').evaluateAll((nodos) => (
      nodos.map((nodo) => nodo.getAttribute('aria-label'))
    ));
    expect(nombres, 'El orden del menú es el acordado').toEqual([
      'Resumen',
      'Próximo partido',
      'Partidos',
      'Clasificación',
      'Plantilla',
    ]);
    await expect(dashboard.bloqueAdministracion, 'Un jugador no ve el bloque de Administración').toHaveCount(0);
  });

  await test.step('en 1024 px sigue el dashboard y en 1023 vuelve el móvil', async () => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(dashboard.menu, 'En el corte lg el menú sigue visible').toBeVisible();
    await expect(dashboard.barraInferior, 'En el corte lg la barra inferior sigue oculta').toBeHidden();

    await page.setViewportSize({ width: 1023, height: 800 });
    await expect(dashboard.menu, 'Por debajo de lg el menú no se ve').toBeHidden();
    await expect(dashboard.barraInferior, 'Por debajo de lg vuelve la barra inferior').toBeVisible();
  });
});

test('el menú lateral navega a cada sección', { tag: '@smoke' }, async ({ page }) => {
  test.setTimeout(180000);
  await entrarJugador(page);
  const dashboard = await marco(page);

  for (const enlace of ENLACES) {
    await test.step(`abre ${enlace.nombre}`, async () => {
      const link = dashboard.navPrincipal.getByRole('link', { name: enlace.nombre, exact: true });
      // El marco ya abre en Resumen. Pulsar el enlace actual arranca una
      // navegación que la URL y el testid de Resumen dan por terminada, y el
      // clic siguiente compite con ella.
      if (await link.getAttribute('aria-current') !== 'page') {
        await link.click();
        await page.waitForURL(new RegExp(`${enlace.href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
      }
      await expect(page, `La URL es ${enlace.href}`).toHaveURL(new RegExp(`${enlace.href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
      await expect(link, `${enlace.nombre} queda marcado como página actual`).toHaveAttribute('aria-current', 'page');
      await expect(page.getByTestId(enlace.listo), `La sección ${enlace.nombre} está montada`).toBeVisible({ timeout: 30000 });
      await expect(dashboard.cuenta, 'La cuenta sigue arriba a la derecha').toBeVisible();
    });
  }
});

test('un jugador ve el dashboard sin el bloque de Administración', { tag: '@smoke' }, async ({ page }) => {
  const cuenta = cuentaJugadorSinAdmin();

  await test.step('entra como jugador', async () => {
    await aplicarSesion(page, cuenta.email, cuenta.password);
  });

  const dashboard = await marco(page);

  await test.step('el menú principal está y Administración no', async () => {
    await expect(dashboard.cuenta, 'La ficha de jugador no es admin').toHaveAttribute('data-es-admin', 'false');
    await expect(dashboard.navPrincipal.getByRole('link', { name: 'Plantilla' }), 'El jugador ve Plantilla').toBeVisible();
    await expect(dashboard.bloqueAdministracion, 'El jugador no ve Administración').toHaveCount(0);
    await expect(dashboard.linkObjeciones, 'No hay enlace a Objeciones').toHaveCount(0);
    await expect(dashboard.linkInvitaciones, 'No hay enlace a Invitaciones').toHaveCount(0);
    await expect(dashboard.linkTemporadas, 'No hay enlace a Temporadas').toHaveCount(0);
    await expect(page.getByTestId('linkConfiguracion'), 'No hay enlace a Configuración').toHaveCount(0);
    await expect(page.getByTestId('linkConfiguracionGrupo'), 'No hay Configuración del grupo en el selector').toHaveCount(0);
  });

  await test.step('el contador de pendientes no responde al jugador', async () => {
    const respuesta = await page.request.get('/api/admin/pendientes');
    expect(respuesta.status(), 'Un jugador no lee los pendientes de admin').toBe(403);
  });
});

test('el admin ve Objeciones e Invitaciones con el contador de pendientes', { tag: '@smoke' }, async ({ page }) => {
  const { email, password } = credencialesAdmin();

  await test.step('entra como admin', async () => {
    await aplicarSesion(page, email, password);
  });

  const dashboard = await marco(page);

  await test.step('el bloque de Administración está en el menú', async () => {
    await expect(dashboard.cuenta, 'La sesión es de admin').toHaveAttribute('data-es-admin', 'true');
    await expect(dashboard.bloqueAdministracion, 'El admin ve el bloque Administración').toBeVisible();
    await expect(
      dashboard.bloqueAdministracion.getByRole('heading', { name: 'Administración' }),
      'El bloque se llama Administración',
    ).toBeVisible();
  });

  await test.step('cada contador coincide con los pendientes de la API', async () => {
    const respuesta = await page.request.get('/api/admin/pendientes');
    expect(respuesta.ok(), 'El admin puede leer los pendientes').toBeTruthy();
    const cuerpo = await respuesta.json() as { objeciones: number; invitaciones: number };
    await expect(dashboard.contadorObjeciones, 'El contador de objeciones coincide con la API').toHaveText(String(cuerpo.objeciones));
    await expect(dashboard.contadorInvitaciones, 'El contador de invitaciones coincide con la API').toHaveText(String(cuerpo.invitaciones));
    await expect(dashboard.linkObjeciones, 'Objeciones anuncia sus pendientes').toHaveAttribute(
      'aria-label',
      cuerpo.objeciones === 1 ? 'Objeciones, 1 pendiente' : `Objeciones, ${cuerpo.objeciones} pendientes`,
    );
    await expect(dashboard.linkInvitaciones, 'Invitaciones anuncia sus pendientes').toHaveAttribute(
      'aria-label',
      cuerpo.invitaciones === 1 ? 'Invitaciones, 1 pendiente' : `Invitaciones, ${cuerpo.invitaciones} pendientes`,
    );
  });

  await test.step('Objeciones e Invitaciones abren su ruta', async () => {
    await dashboard.linkObjeciones.click();
    await expect(page, 'La URL es la de objeciones').toHaveURL(/\/administracion\/objeciones$/);
    await expect(page.getByTestId('paginaObjeciones'), 'La página de objeciones está montada').toBeVisible();
    await expect(dashboard.linkObjeciones, 'Objeciones queda como página actual').toHaveAttribute('aria-current', 'page');

    await dashboard.linkInvitaciones.click();
    await expect(page, 'La URL es la de invitaciones').toHaveURL(/\/administracion\/invitaciones$/);
    await expect(page.getByTestId('paginaInvitaciones'), 'La página de invitaciones está montada').toBeVisible();
    await expect(dashboard.linkInvitaciones, 'Invitaciones queda como página actual').toHaveAttribute('aria-current', 'page');
    await expect(dashboard.linkObjeciones, 'Objeciones deja de ser la página actual').not.toHaveAttribute('aria-current', 'page');
  });
});

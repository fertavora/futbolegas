import { expect, test } from '@playwright/test';
import { irA } from './helpers/irA';
import { esperarSesionAsentada } from './helpers/esperarSesionAsentada';
import { cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import {
  AccesoJugadoresPage,
  AdministracionPage,
  HeaderPage,
  SuperadminEncuestaPage,
  SuperadminPage,
} from './pageobjects';

const PATRON_ENCUESTA = /^Encuesta( · \d+)?$/;

function credencialesSuperadmin() {
  return {
    email: process.env.TEST_SUPERADMIN_EMAIL || 'superadmin@futbolegas.com',
    password: process.env.TEST_SUPERADMIN_PASSWORD || 'password123',
  };
}

async function entrarComoSuperadmin(page: AdministracionPage['page']) {
  const { email, password } = credencialesSuperadmin();
  const administracion = new AdministracionPage(page);
  await administracion.goto();
  await administracion.login(email, password);
  await expect(page, 'El superadmin sale de /login').not.toHaveURL(/\/login/);
  await esperarSesionAsentada(page);
}

test('el superadmin abre el panel desde el menú de cuenta', { tag: '@smoke' }, async ({ page }) => {
  const header = new HeaderPage(page);
  const panel = new SuperadminPage(page);

  await test.step('entra y ve Panel superadmin justo encima de Cerrar sesión', async () => {
    await entrarComoSuperadmin(page);
    await header.abrirMenu();
    await expect(header.menuSuperadmin, 'El menú ofrece Panel superadmin').toBeVisible();
    await expect(header.menuSuperadmin, 'La opción se llama Panel superadmin').toHaveText('Panel superadmin');
    const orden = await header.menuCuenta.evaluate((raiz) =>
      Array.from(raiz.querySelectorAll('[data-testid]')).map((nodo) => nodo.getAttribute('data-testid')),
    );
    const indicePanel = orden.indexOf('menuSuperadmin');
    const indiceSalir = orden.indexOf('menuCerrarSesion');
    expect(indicePanel, 'Panel superadmin está en el menú').toBeGreaterThanOrEqual(0);
    expect(indiceSalir, 'Cerrar sesión está en el menú').toBeGreaterThanOrEqual(0);
    expect(indicePanel, 'Panel superadmin queda justo encima de Cerrar sesión').toBe(indiceSalir - 1);
  });

  await test.step('la opción lleva al panel', async () => {
    await header.menuSuperadmin.click();
    await page.waitForURL((url) => url.pathname === '/superadmin', { waitUntil: 'domcontentloaded' });
    await panel.isReady();
    await expect(header.cabeceraSuperadmin, 'En el panel se ve la cabecera de superadmin').toBeVisible();
  });
});

test('un jugador normal no ve Panel superadmin en el menú de cuenta', { tag: '@smoke' }, async ({ page }) => {
  const acceso = new AccesoJugadoresPage(page);
  const header = new HeaderPage(page);
  const cuenta = cuentaJugadorSinAdmin();

  await test.step('el jugador entra y abre el menú', async () => {
    await acceso.goto();
    await acceso.entrar(cuenta.email, cuenta.password);
    await page.waitForURL((url) => url.pathname !== '/acceso-jugadores', { waitUntil: 'domcontentloaded' });
    await esperarSesionAsentada(page);
    await header.abrirMenu();
  });

  await test.step('el menú no ofrece el panel de superadmin', async () => {
    await expect(header.menuCerrarSesion, 'El jugador sí ve Cerrar sesión').toBeVisible();
    await expect(header.menuSuperadmin, 'Un jugador normal no ve Panel superadmin').toHaveCount(0);
  });
});

test('la cabecera de superadmin abre la encuesta y vuelve a la app', { tag: '@smoke' }, async ({ page }) => {
  const header = new HeaderPage(page);
  const panel = new SuperadminPage(page);
  const encuesta = new SuperadminEncuestaPage(page);

  await test.step('en el panel el enlace de encuesta sigue el patrón acordado', async () => {
    await entrarComoSuperadmin(page);
    await panel.goto();
    await panel.isReady();
    await expect(header.enlaceCabeceraEncuesta, 'La cabecera muestra el enlace de la encuesta').toBeVisible();
    await expect(header.enlaceCabeceraEncuesta, 'El texto es Encuesta o Encuesta · N').toHaveText(PATRON_ENCUESTA);
  });

  await test.step('el enlace de la cabecera abre los resultados', async () => {
    await header.enlaceCabeceraEncuesta.click();
    await page.waitForURL((url) => url.pathname === '/superadmin/encuesta', { waitUntil: 'domcontentloaded' });
    await encuesta.isReady();
    await expect(header.enlaceCabeceraEncuesta, 'En resultados el texto sigue el mismo patrón').toHaveText(PATRON_ENCUESTA);
  });

  await test.step('Volver a la app saca del área superadmin', async () => {
    await expect(header.enlaceVolverApp, 'La cabecera ofrece Volver a la app').toBeVisible();
    await expect(header.enlaceVolverApp, 'El enlace dice Volver a la app').toHaveText('← Volver a la app');
    await header.enlaceVolverApp.click();
    await page.waitForURL((url) => !url.pathname.startsWith('/superadmin'), { waitUntil: 'domcontentloaded' });
    await expect(page, 'Volver a la app deja el área superadmin').not.toHaveURL(/\/superadmin/);
    await expect(header.cabeceraSuperadmin, 'Ya no se ve la cabecera de superadmin').toHaveCount(0);
    await irA(page, '/');
    await expect(page, 'La raíz de la app resuelve el inicio del superadmin').not.toHaveURL(/\/superadmin/);
    await expect(page, 'La raíz no deja al superadmin en el acceso de jugadores').not.toHaveURL(/\/acceso-jugadores/);
  });
});

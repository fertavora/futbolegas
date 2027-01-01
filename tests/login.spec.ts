import { expect, test } from './fixtures/baseFixture';
import { fillControlado } from './helpers/fillControlado';
import { irA } from './helpers/irA';
import { esRutaAdministracion, rutaGrupo, SLUG_GRUPO_PRUEBA } from './helpers/grupoPrueba';
import { AdministracionPage, HeaderPage } from './pageobjects';

const AVISO_SIN_JUGADOR = 'Esta cuenta no tiene un jugador vinculado.';

function credencialesAdmin() {
  const email = process.env.TEST_USER_EMAIL;
  const password = process.env.TEST_USER_PASSWORD;
  expect(email, 'TEST_USER_EMAIL tiene que estar definido').toBeTruthy();
  expect(password, 'TEST_USER_PASSWORD tiene que estar definido').toBeTruthy();
  return { email: email!, password: password! };
}

test('Sin sesión, Entrar abre el acceso de jugadores', { tag: '@smoke' }, async ({ page }) => {
  await test.step('la raíz sin sesión redirige al acceso de jugadores', async () => {
    await irA(page, '/');
    await expect(page, 'Sin sesión la raíz abre el acceso de jugadores').toHaveURL(/\/acceso-jugadores/);
    await expect(page.getByTestId('tituloAccesoJugadores'), 'El título de acceso jugadores está visible').toBeVisible();
    await expect(page.getByTestId('botonContinuarGoogle'), 'El botón de Google está visible').toBeVisible();
    await expect(page.getByTestId('inputTelefonoJugador'), 'No hay campo de teléfono').toHaveCount(0);
    await expect(page.getByTestId('linkAccesoAdmin'), 'El acceso de jugadores no enlaza a /login').toHaveCount(0);
  });
});

test.describe('smoke de administración', () => {
  test.skip(
    !process.env.TEST_USER_EMAIL || !process.env.TEST_USER_PASSWORD,
    'Sin TEST_USER_EMAIL y TEST_USER_PASSWORD no se inicia sesión. El smoke de Vercel no inyecta esas variables.',
  );

  test('el admin entra y la plantilla lista jugadores', { tag: '@smoke' }, async ({ page }) => {
    const email = process.env.TEST_USER_EMAIL!;
    const password = process.env.TEST_USER_PASSWORD!;
    const administracion = new AdministracionPage(page);

    await test.step('el login de administración termina en /administracion', async () => {
      const base = process.env.BASE_URL || 'http://localhost:6300';
      await page.context().addCookies([{
        name: 'futbolegas_grupo',
        value: SLUG_GRUPO_PRUEBA,
        url: base,
        httpOnly: false,
        secure: base.startsWith('https://'),
        sameSite: 'Lax',
      }]);
      await administracion.goto();
      await administracion.login(email, password);
      await page.waitForURL((url) => esRutaAdministracion(url.pathname), { waitUntil: 'domcontentloaded' });
      await expect(page, 'El login abre la administración del grupo de prueba').toHaveURL(new RegExp(`${rutaGrupo('/administracion')}$`));
      await expect(page.getByTestId('tituloAdministracion'), 'Se ve Administración').toBeVisible();
    });

    await test.step('la pestaña Plantilla muestra el alta y al menos un jugador', async () => {
      await administracion.tabPlantilla.click();
      await expect(administracion.inputNuevoJugadorNombre, 'El alta de la plantilla está visible').toBeVisible();
      await expect(administracion.inputBuscarJugador, 'La búsqueda de la plantilla está visible').toBeVisible();
      await expect(administracion.nombresJugador.first(), 'Hay al menos un jugador en la plantilla').toBeVisible();
      const total = await administracion.nombresJugador.count();
      expect(total, 'La plantilla tiene al menos un jugador').toBeGreaterThan(0);
    });
  });
});

test('Login válido', async ({ homePage }) => {
  const administracion: AdministracionPage = await homePage.gotoAdministracion();

  await test.step('el acceso de jugadores no sustituye al formulario de administración', async () => {
    await expect(homePage.page.getByTestId('linkAccesoJugadores'), 'El enlace de jugadores debe verse junto al login de administración').toBeVisible();
    await expect(administracion.inputUser, 'El campo de email de administración sigue visible').toBeVisible();
    await expect(administracion.inputPassword, 'El campo de contraseña de administración sigue visible').toBeVisible();
  });

  await administracion.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);

  await test.step('el formulario de alta está en la pestaña Plantilla', async () => {
    await administracion.tabPlantilla.click();
    await expect(administracion.inputNuevoJugadorNombre, 'El campo nombre de jugador debe ser visible').toBeVisible();
    await expect(administracion.inputNuevoJugadorDorsal, 'El campo dorsal de jugador debe ser visible').toBeVisible();
    await expect(homePage.page.getByTestId('nuevoJugadorTelefono'), 'El alta no pide teléfono').toHaveCount(0);
    await expect(administracion.buttonGuardarNuevoJugador, 'El botón añadir jugador debe ser visible').toBeVisible();
    await expect(homePage.page.getByTestId('bloqueInvitacionesGrupo'), 'Plantilla muestra el enlace del grupo').toBeVisible();
    await expect(administracion.inputBuscarJugador, 'La búsqueda de jugadores debe ser visible').toBeVisible();
  });

  await test.step('el menú del avatar muestra Administración solo tras entrar como admin', async () => {
    await homePage.header.waitForCuenta();
    await homePage.header.abrirMenu();
    await expect(homePage.header.menuReglas, 'Reglas ya no está en el menú').toHaveCount(0);
    await expect(homePage.header.menuAdministracion, 'Un admin ve Administración').toBeVisible();
    await expect(homePage.header.menuMiPerfil, 'Un admin no ve Mi perfil').toHaveCount(0);
    await expect(homePage.header.selectorTema, 'El tema está en el menú de la cuenta').toBeVisible();
  });
});

test('el admin entra en administración y el menú le devuelve, sin el aviso de jugador', async ({ page }) => {
  const { email, password } = credencialesAdmin();
  const admin = new AdministracionPage(page);
  const header = new HeaderPage(page);

  await test.step('el login termina en administración', async () => {
    await admin.goto();
    await admin.login(email, password);
    await page.waitForURL((url) => esRutaAdministracion(url.pathname), { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('perfilSinJugador'), 'No aparece el aviso de cuenta sin jugador').toHaveCount(0);
    await expect(page.getByText(AVISO_SIN_JUGADOR), 'Ese texto no se muestra').toHaveCount(0);
  });

  await test.step('desde otra pantalla el menú muestra Administración y lleva allí', async () => {
    await irA(page, '/clasificacion');
    await header.waitForCuenta();
    await header.abrirMenu();
    await expect(header.menuAdministracion, 'El admin ve Administración').toBeVisible();
    await expect(header.menuMiPerfil, 'Sin ficha no se ofrece Mi perfil como si fuera jugador').toHaveCount(0);
    await header.menuAdministracion.click();
    await page.waitForURL((url) => esRutaAdministracion(url.pathname), { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(AVISO_SIN_JUGADOR), 'Volver a administración no enseña el aviso').toHaveCount(0);
  });
});

test('un next a Mi perfil no deja al admin en el aviso de jugador', async ({ page }) => {
  const { email, password } = credencialesAdmin();
  const admin = new AdministracionPage(page);

  await test.step('pide volver al perfil y acaba en administración', async () => {
    await page.goto(`/login?next=${encodeURIComponent('/mi-perfil')}`);
    await admin.waitForInteractive();
    await admin.login(email, password);
    await page.waitForURL((url) => esRutaAdministracion(url.pathname), { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('perfilSinJugador'), 'No se muestra el aviso de cuenta sin jugador').toHaveCount(0);
    await expect(page.getByText(AVISO_SIN_JUGADOR), 'Ese texto no se muestra').toHaveCount(0);
  });
});

test('un next interno lleva al admin a esa pantalla y el menú sigue ofreciendo Administración', async ({ page }) => {
  const { email, password } = credencialesAdmin();
  const admin = new AdministracionPage(page);
  const header = new HeaderPage(page);

  await test.step('desde el login vuelve a la clasificación', async () => {
    await page.goto(`/login?next=${encodeURIComponent('/clasificacion')}`);
    await admin.waitForInteractive();
    await admin.login(email, password);
    await page.waitForURL((url) => url.pathname === '/clasificacion' || url.pathname.endsWith('/clasificacion'), { waitUntil: 'domcontentloaded' });
    await header.waitForCuenta();
    await header.abrirMenu();
    await expect(header.menuAdministracion, 'El menú sigue ofreciendo Administración').toBeVisible();
    await header.menuAdministracion.click();
    await page.waitForURL((url) => esRutaAdministracion(url.pathname), { waitUntil: 'domcontentloaded' });
  });
});

test('un admin de grupo no entra por /login y el superadmin sí', async ({ page }) => {
  const administracion = new AdministracionPage(page);
  const grupoAdmin = {
    email: process.env.TEST_PLAYER_EMAIL || 'jugador1@futbolegas.com',
    password: process.env.TEST_PLAYER_PASSWORD || 'password123',
  };
  const superadmin = {
    email: process.env.TEST_SUPERADMIN_EMAIL || 'superadmin@futbolegas.com',
    password: process.env.TEST_SUPERADMIN_PASSWORD || 'password123',
  };

  await test.step('/login lleva noindex y no aparece enlazado', async () => {
    await page.goto('/acceso-jugadores');
    await expect(page.getByTestId('linkAccesoAdmin'), 'No hay enlace visible a /login').toHaveCount(0);
    const html = await (await page.request.get('/login')).text();
    expect(html, '/login pide no indexar').toMatch(/noindex/i);
  });

  await test.step('un admin de grupo recibe un error genérico y no queda sesión', async () => {
    await administracion.goto();
    await administracion.login(grupoAdmin.email, grupoAdmin.password);
    await expect(page.getByTestId('loginError'), 'El error no revela el motivo').toHaveText('No se pudo iniciar sesión.');
    await expect(page, 'Sigue en /login').toHaveURL(/\/login/);
    await page.goto('/administracion');
    await expect(page, 'La sesión del admin de grupo no queda abierta').toHaveURL(/\/acceso-jugadores/);
  });

  await test.step('el superadmin de la tabla entra por /login', async () => {
    await administracion.goto();
    await administracion.login(superadmin.email, superadmin.password);
    await page.waitForURL((url) => url.pathname.includes('/administracion') || url.pathname === '/', { waitUntil: 'domcontentloaded' });
    await expect(page, 'El superadmin no se queda en /login').not.toHaveURL(/\/login/);
  });
});

test('el admin de grupo del seed entra por el acceso de prueba', async ({ page }) => {
  const grupoAdmin = {
    email: process.env.TEST_PLAYER_EMAIL || 'jugador1@futbolegas.com',
    password: process.env.TEST_PLAYER_PASSWORD || 'password123',
  };

  await test.step('la cuenta de prueba deja entrar al admin de grupo', async () => {
    await page.goto('/acceso-jugadores');
    await expect(page.getByTestId('accesoPruebaForm'), 'El acceso de prueba está hidratado').toHaveAttribute('data-hydrated', 'true');
    await fillControlado(page.getByTestId('inputEmailPrueba'), grupoAdmin.email);
    await fillControlado(page.getByTestId('inputPasswordPrueba'), grupoAdmin.password);
    await page.getByTestId('buttonEntrarPrueba').click();
    await page.waitForURL((url) => url.pathname !== '/acceso-jugadores', { waitUntil: 'domcontentloaded' });
    await expect(page, 'El admin de grupo entra con su cuenta de prueba').not.toHaveURL(/\/acceso-jugadores/);
  });
});

test('Mostrar/ocultar contraseña', async ({ page }) => {
  const administracion = new AdministracionPage(page);
  await administracion.goto();
  await fillControlado(administracion.inputPassword, 'password123');

  await test.step('la contraseña está oculta por defecto', async () => {
    await expect(administracion.inputPassword, 'El campo debe ser type=password por defecto').toHaveAttribute('type', 'password');
  });

  await test.step('el botón revela la contraseña en texto plano', async () => {
    await administracion.buttonTogglePassword.click();
    await expect(administracion.inputPassword, 'El campo debe pasar a type=text al mostrar la contraseña').toHaveAttribute('type', 'text');
    await expect(administracion.inputPassword, 'El valor escrito debe conservarse').toHaveValue('password123');
  });

  await test.step('el botón vuelve a ocultar la contraseña', async () => {
    await administracion.buttonTogglePassword.click();
    await expect(administracion.inputPassword, 'El campo debe volver a type=password').toHaveAttribute('type', 'password');
  });
});

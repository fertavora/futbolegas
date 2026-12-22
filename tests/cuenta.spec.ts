import { expect, test, type Page } from '@playwright/test';
import { colorAvatar, inicialesDeNombre } from '@/lib/avatarCuenta';
import { jugadorTieneFoto } from '@/lib/jugadorAvatar';
import { irA } from './helpers/irA';
import { esperarSesionAsentada } from './helpers/esperarSesionAsentada';
import { cuentaJugadorSecundario } from './helpers/cuentasJugador';
import { AccesoJugadoresPage, AdministracionPage, ClasificacionPage, HeaderPage, PerfilPage } from './pageobjects';

const cuenta = cuentaJugadorSecundario();

const ETIQUETA_POSICION: Record<string, string> = {
  defensa: 'Defensa',
  mediocampista: 'Mediocampista',
  delantero: 'Delantero',
};

type PerfilApi = {
  id: number;
  nombre: string;
  dorsal: number;
  avatar_image: string;
  posicion_principal: string | null;
};

function contraste(fondo: string, texto: string) {
  const luminancia = (hex: string) => {
    const valor = parseInt(hex.slice(1), 16);
    const canales = [(valor >> 16) & 255, (valor >> 8) & 255, valor & 255].map((canal) => {
      const s = canal / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * canales[0] + 0.7152 * canales[1] + 0.0722 * canales[2];
  };
  const clara = Math.max(luminancia(fondo), luminancia(texto));
  const oscura = Math.min(luminancia(fondo), luminancia(texto));
  return (clara + 0.05) / (oscura + 0.05);
}

function detalleEsperado(perfil: PerfilApi) {
  const partes = [String(perfil.dorsal)];
  const posicion = perfil.posicion_principal ? ETIQUETA_POSICION[perfil.posicion_principal] : undefined;
  if (posicion) partes.push(posicion);
  return partes.join(' · ');
}

async function perfilDesdeSesion(page: Page): Promise<PerfilApi> {
  const response = await page.request.get('/api/perfil');
  expect(response.ok(), 'El perfil de la sesión debe responder').toBeTruthy();
  const body = await response.json();
  return body.data;
}

async function entrarComoJugador(page: Page) {
  const acceso = new AccesoJugadoresPage(page);
  await acceso.goto();
  await acceso.entrar(cuenta.email, cuenta.password);
  await page.waitForURL((url) => url.pathname !== '/acceso-jugadores', { waitUntil: 'domcontentloaded' });
  await esperarSesionAsentada(page);
  if (new URL(page.url()).pathname !== '/mi-perfil') {
    await irA(page, '/mi-perfil');
  }
  const perfil = new PerfilPage(page);
  await perfil.isReady();
  const header = new HeaderPage(page);
  await header.waitForCuenta();
  return { header, perfil, datos: await perfilDesdeSesion(page) };
}

test('iniciales y color del avatar son estables y con contraste AA', () => {
  expect(inicialesDeNombre('Ana Ruiz'), 'Dos palabras usan la primera y la última inicial').toBe('AR');
  expect(inicialesDeNombre('Ana'), 'Un solo nombre usa dos letras').toBe('AN');
  expect(inicialesDeNombre('   '), 'Sin letras no hay iniciales').toBe('');
  expect(inicialesDeNombre('María José'), 'La tilde no parte la inicial').toBe('MJ');
  expect(colorAvatar(11), 'El mismo id devuelve el mismo color').toEqual(colorAvatar(3));
  expect(colorAvatar(null), 'Sin id el color es el neutro').toEqual(colorAvatar(undefined));

  for (let id = 0; id < 8; id += 1) {
    const color = colorAvatar(id);
    expect(contraste(color.background, color.foreground), `El tono ${id} cumple AA`).toBeGreaterThanOrEqual(4.5);
  }
  const neutro = colorAvatar(null);
  expect(contraste(neutro.background, neutro.foreground), 'El neutro cumple AA').toBeGreaterThanOrEqual(4.5);
});

test('sin sesión, Entrar lleva al acceso de jugadores y el próximo partido enlaza las reglas', async ({ page }) => {
  const header = new HeaderPage(page);

  await test.step('el header muestra Entrar y no hay pestaña Más', async () => {
    await page.goto('/');
    await header.waitForCuenta();
    await expect(header.linkEntrar, 'Sin sesión se muestra Entrar').toBeVisible();
    await expect(header.botonCuenta, 'Sin sesión no hay avatar').toHaveCount(0);
    await expect(page.getByTestId('menuButton'), 'No hay pestaña Más').toHaveCount(0);
    await expect(page.getByTestId('themeToggle'), 'El toggle de tema ya no está en el header').toHaveCount(0);
  });

  await test.step('próximo partido no enlaza las reglas', async () => {
    await irA(page, '/proximoPartido');
    await expect(page.getByTestId('linkVerReglas'), 'Las reglas ya no están en esta página').toHaveCount(0);
  });

  await test.step('Entrar abre el acceso de jugadores', async () => {
    await irA(page, '/');
    await header.waitForCuenta();
    await header.irAAccesoDesdeMenu();
    await expect(page, 'Entrar lleva al acceso de jugadores y recuerda el inicio').toHaveURL(/\/acceso-jugadores\?next=(%2F|\/)$/);
    await expect(page.getByTestId('tituloAccesoJugadores'), 'Se ve el acceso de jugadores').toBeVisible();
  });
});

test('sin sesión, Entrar abre el menú, el tema se conserva y no hay opciones de cuenta', async ({ page }) => {
  const header = new HeaderPage(page);

  await test.step('la píldora abre la hoja y no ofrece acciones de sesión', async () => {
    await page.goto('/');
    await header.waitForCuenta();
    await expect(header.linkEntrar, 'Sin sesión se muestra la píldora Entrar').toBeVisible();
    await expect(header.linkEntrar, 'Anuncia un menú').toHaveAttribute('aria-haspopup', 'menu');
    await expect(header.linkEntrar, 'Empieza cerrado').toHaveAttribute('aria-expanded', 'false');
    await expect(header.botonCuenta, 'Sin sesión no hay avatar').toHaveCount(0);
    const caja = await header.linkEntrar.boundingBox();
    expect(caja, 'La píldora tiene caja').not.toBeNull();
    expect(caja!.width, 'La zona táctil mide al menos 44 px de ancho').toBeGreaterThanOrEqual(44);
    expect(caja!.height, 'La zona táctil mide al menos 44 px de alto').toBeGreaterThanOrEqual(44);
    await header.linkEntrar.click();
    await expect(header.linkEntrar, 'La píldora queda expandida').toHaveAttribute('aria-expanded', 'true');
    await expect(header.menuCuenta, 'En el móvil es una hoja').toHaveAttribute('role', 'dialog');
    await expect(header.textoSinSesion, 'La cabecera indica que no hay sesión').toHaveText('No has iniciado sesión');
    await expect(header.botonEntrarMenu, 'El botón principal es Entrar').toBeVisible();
    const orden = await header.menuCuenta.evaluate((raiz) =>
      Array.from(raiz.querySelectorAll('[data-testid]')).map((nodo) => nodo.getAttribute('data-testid')),
    );
    const indice = (id: string) => {
      const posicion = orden.indexOf(id);
      expect(posicion, `${id} está en el menú`).toBeGreaterThanOrEqual(0);
      return posicion;
    };
    expect(indice('textoSinSesion'), 'El aviso queda antes de Entrar').toBeLessThan(indice('botonEntrarMenu'));
    expect(indice('botonEntrarMenu'), 'Entrar queda antes de Reglas').toBeLessThan(indice('menuReglas'));
    expect(indice('menuReglas'), 'Reglas queda antes del tema').toBeLessThan(indice('selectorTema'));
    await expect(header.menuMiPerfil, 'Sin sesión no está Mi perfil').toHaveCount(0);
    await expect(header.menuAdministracion, 'Sin sesión no está Administración').toHaveCount(0);
    await expect(header.menuNotificaciones, 'Sin sesión no están las notificaciones').toHaveCount(0);
    await expect(header.menuCerrarSesion, 'Sin sesión no está Cerrar sesión').toHaveCount(0);
    const temaClaro = page.getByRole('button', { name: 'Tema claro' });
    const temaOscuro = page.getByRole('button', { name: 'Tema oscuro' });
    const temaSistema = page.getByRole('button', { name: 'Tema del sistema' });
    await expect(temaSistema, 'El tema del sistema es el activo por defecto').toHaveAttribute('aria-pressed', 'true');
    const zona = await temaClaro.boundingBox();
    expect(zona!.width, 'Cada opción de tema mide al menos 44 px de ancho').toBeGreaterThanOrEqual(44);
    expect(zona!.height, 'Cada opción de tema mide al menos 44 px de alto').toBeGreaterThanOrEqual(44);
    await expect(temaOscuro, 'Tema oscuro está en el menú').toBeVisible();
    await temaOscuro.click();
    await expect(temaOscuro, 'Tema oscuro queda pulsado').toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html'), 'El documento pasa a oscuro').toHaveClass(/dark/);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('theme')), {
      message: 'El tema queda guardado en el navegador',
    }).toBe('dark');
  });

  await test.step('al recargar sigue en oscuro', async () => {
    await page.reload();
    await header.waitForCuenta();
    await expect(page.locator('html'), 'Sigue en oscuro tras recargar').toHaveClass(/dark/);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('theme')), {
      message: 'El almacenamiento no se borra al recargar',
    }).toBe('dark');
    await header.linkEntrar.click();
    await expect(page.getByRole('button', { name: 'Tema oscuro' }), 'Tema oscuro sigue activo').toHaveAttribute('aria-pressed', 'true');
  });

  await test.step('entrar como jugador no cambia el tema', async () => {
    await entrarComoJugador(page);
    await expect(page.locator('html'), 'Entrar no cambia el tema').toHaveClass(/dark/);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('theme')), {
      message: 'La sesión no borra el tema guardado',
    }).toBe('dark');
    await header.abrirMenu();
    await expect(page.getByRole('button', { name: 'Tema oscuro' }), 'El menú de la cuenta conserva el tema oscuro').toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('escritorio sin sesión', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('la píldora abre un desplegable', async ({ page }) => {
    const header = new HeaderPage(page);

    await test.step('el menú es un desplegable y no ofrece la cuenta', async () => {
      await page.goto('/');
      await header.waitForCuenta();
      await expect(header.linkEntrar, 'Anuncia un menú').toHaveAttribute('aria-haspopup', 'menu');
      await header.linkEntrar.click();
      await expect(header.linkEntrar, 'Queda expandido').toHaveAttribute('aria-expanded', 'true');
      await expect(header.menuCuenta, 'En escritorio es un menú').toHaveAttribute('role', 'menu');
      await expect(header.textoSinSesion, 'La cabecera indica que no hay sesión').toBeVisible();
      await expect(header.menuReglas, 'Reglas está en el menú').toBeVisible();
      await expect(header.selectorTema, 'El tema está en el menú').toBeVisible();
      await expect(header.menuMiPerfil, 'Sin sesión no está Mi perfil').toHaveCount(0);
      await expect(header.menuAdministracion, 'Sin sesión no está Administración').toHaveCount(0);
      await expect(header.menuNotificaciones, 'Sin sesión no están las notificaciones').toHaveCount(0);
      await expect(header.menuCerrarSesion, 'Sin sesión no está Cerrar sesión').toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(header.menuCuenta, 'Escape cierra el menú').toHaveCount(0);
      await expect(header.linkEntrar, 'El foco vuelve a la píldora').toBeFocused();
    });
  });
});

test.describe.serial('cuenta con sesión de jugador', () => {
  test('desde la clasificación se llega al perfil y cerrar sesión pide confirmación', async ({ page }) => {
    const clasificacion = new ClasificacionPage(page);
    const { header, perfil, datos } = await entrarComoJugador(page);

    await test.step('el avatar está en el header con zona táctil de 44 px', async () => {
      await expect(header.botonCuenta, 'Hay avatar con sesión').toBeVisible();
      await expect(header.botonCuenta, 'El nombre accesible es el del jugador').toHaveAttribute('aria-label', `Cuenta de ${datos.nombre}`);
      await expect(header.botonCuenta, 'Anuncia un menú').toHaveAttribute('aria-haspopup', /dialog|menu/);
      await expect(header.botonCuenta, 'Empieza cerrado').toHaveAttribute('aria-expanded', 'false');
      await expect(header.linkEntrar, 'Con sesión no se muestra Entrar').toHaveCount(0);
      const caja = await header.botonCuenta.boundingBox();
      expect(caja, 'El botón tiene caja').not.toBeNull();
      expect(caja!.width, 'La zona táctil mide al menos 44 px de ancho').toBeGreaterThanOrEqual(44);
      expect(caja!.height, 'La zona táctil mide al menos 44 px de alto').toBeGreaterThanOrEqual(44);
      if (jugadorTieneFoto(datos.avatar_image)) {
        const foto = header.botonCuenta.locator('img');
        await expect(foto, 'Se ve la foto del jugador').toBeVisible();
        await expect(foto, 'La foto es decorativa').toHaveAttribute('alt', '');
      } else {
        await expect(header.botonCuenta.locator('[aria-hidden="true"]'), 'Las iniciales no se anuncian solas').toHaveText(inicialesDeNombre(datos.nombre));
      }
    });

    await test.step('abrirlo enfoca Reglas y Escape devuelve el foco', async () => {
      // page.goto compite con el replace a /mi-perfil que deja el acceso.
      await irA(page, '/clasificacion');
      await clasificacion.isReady();
      await header.waitForCuenta();
      await header.abrirMenu();
      await expect(header.botonCuenta, 'El botón queda expandido').toHaveAttribute('aria-expanded', 'true');
      await expect(header.menuCuenta, 'En el móvil es una hoja').toHaveAttribute('role', 'dialog');
      await expect(page.getByTestId('cabeceraCuentaNombre'), 'La cabecera muestra el nombre').toHaveText(datos.nombre);
      await expect(page.getByTestId('cabeceraCuentaDetalle'), 'La cabecera muestra dorsal y posición').toHaveText(detalleEsperado(datos));
      await expect(header.menuReglas, 'El foco inicial es Reglas').toBeFocused();
      const fila = await header.menuReglas.boundingBox();
      // A escala 3x el navegador devuelve alturas decimales (p. ej. 47.999969).
      // La fila mide 48 px; se admite hasta 0.5 px de redondeo.
      expect(fila!.height, 'La fila mide al menos 48 px').toBeGreaterThanOrEqual(47.5);
      await expect(header.menuMiPerfil, 'Mi perfil sigue en el menú').toBeVisible();
      await expect(header.menuAdministracion, 'Un jugador no ve Administración').toHaveCount(0);
      await expect(header.selectorTema, 'El tema está en el menú de la cuenta').toBeVisible();
      const temaClaro = page.getByRole('button', { name: 'Tema claro' });
      const temaOscuro = page.getByRole('button', { name: 'Tema oscuro' });
      const temaSistema = page.getByRole('button', { name: 'Tema del sistema' });
      await expect(temaSistema, 'El tema del sistema es el activo por defecto').toHaveAttribute('aria-pressed', 'true');
      const zona = await temaClaro.boundingBox();
      expect(zona!.width, 'Cada opción de tema mide al menos 44 px de ancho').toBeGreaterThanOrEqual(44);
      expect(zona!.height, 'Cada opción de tema mide al menos 44 px de alto').toBeGreaterThanOrEqual(44);
      await expect(temaOscuro, 'Tema oscuro está en el menú').toBeVisible();
      await expect(header.menuMiPerfil, 'Mi perfil sigue visible tras revisar el tema').toBeVisible();
      await page.keyboard.press('Escape');
      await expect(header.menuCuenta, 'Escape cierra la hoja').toHaveCount(0);
      await expect(header.botonCuenta, 'El foco vuelve al avatar').toBeFocused();
    });

    await test.step('tocar fuera también cierra la hoja', async () => {
      await header.abrirMenu();
      await expect(header.menuCuenta, 'La hoja está abierta').toBeVisible();
      await page.mouse.click(12, 80);
      await expect(header.menuCuenta, 'Tocar fuera cierra la hoja').toHaveCount(0);
    });

    await test.step('deslizar el asa cierra la hoja', async () => {
      await header.abrirMenu();
      await expect(header.menuCuenta, 'La hoja está abierta').toBeVisible();
      const asa = header.menuCuenta.locator('.touch-none');
      await expect(asa, 'El asa está visible').toBeVisible();
      // Si el asa se mide con la hoja todavía en la animación de entrada,
      // el puntero cae fuera y el gesto no cierra.
      await header.menuCuenta.evaluate((hoja) => Promise.all(
        hoja.getAnimations().map((animacion) => animacion.finished.catch(() => undefined)),
      ));
      const caja = await asa.boundingBox();
      expect(caja, 'El asa tiene caja').not.toBeNull();
      await page.mouse.move(caja!.x + caja!.width / 2, caja!.y + caja!.height / 2);
      await page.mouse.down();
      await page.mouse.move(caja!.x + caja!.width / 2, caja!.y + caja!.height / 2 + 160, { steps: 12 });
      await page.mouse.up();
      await expect(header.menuCuenta, 'Deslizar cierra la hoja').toHaveCount(0);
    });

    await test.step('Reglas se abre desde el menú de la cuenta', async () => {
      await irA(page, '/clasificacion');
      await clasificacion.isReady();
      await header.waitForCuenta();
      await header.abrirMenu();
      await header.menuReglas.click();
      await expect(page, 'Reglas sigue en el menú del avatar').toHaveURL(/\/reglas$/);
    });

    await test.step('Mi perfil abre la ficha del jugador', async () => {
      await header.abrirMenu();
      await header.menuMiPerfil.click();
      await page.waitForURL('**/mi-perfil', { waitUntil: 'domcontentloaded' });
      await perfil.isReady();
      await expect(perfil.nombre, 'El perfil es el del jugador de la sesión').toHaveValue(datos.nombre);
    });

    await test.step('cerrar sesión pide confirmación y vuelve a mostrar Entrar', async () => {
      await irA(page, '/clasificacion');
      await clasificacion.isReady();
      await header.waitForCuenta();
      await header.abrirMenu();
      await header.menuCerrarSesion.click();
      await expect(header.confirmacionCerrarSesion, 'La confirmación pregunta si cerrar sesión').toContainText('¿Cerrar sesión?');
      await expect(header.confirmacionCerrarSesion, 'No adelanta el método de acceso').not.toContainText(/sms/i);
      await header.buttonCancelarCerrarSesion.click();
      await expect(header.menuCerrarSesion, 'Cancelar deja la sesión abierta').toBeVisible();
      await expect(header.botonCuenta, 'El avatar sigue visible').toBeVisible();
      await header.menuCerrarSesion.click();
      await header.buttonConfirmarCerrarSesion.click();
      await expect(header.linkEntrar, 'Tras cerrar sesión se muestra Entrar').toBeVisible();
      await expect(header.botonCuenta, 'El avatar desaparece').toHaveCount(0);
      await expect(page, 'Sigue en la clasificación').toHaveURL(/\/clasificacion/);
    });
  });

  test.describe('escritorio', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('en escritorio el avatar abre un dropdown', async ({ page }) => {
      const { header, datos } = await entrarComoJugador(page);

      await test.step('el menú es un desplegable anclado, no una hoja', async () => {
        await expect(header.botonCuenta, 'El avatar sigue visible en escritorio').toBeVisible();
        await expect(header.botonCuenta, 'El nombre accesible es el del jugador').toHaveAttribute('aria-label', `Cuenta de ${datos.nombre}`);
        await header.abrirMenu();
        await expect(header.menuCuenta, 'En escritorio es un menú').toHaveAttribute('role', 'menu');
        await expect(page.getByTestId('cabeceraCuentaNombre'), 'La cabecera muestra el nombre').toHaveText(datos.nombre);
        await expect(header.menuReglas, 'Reglas está en el menú').toBeVisible();
        await expect(header.menuMiPerfil, 'Mi perfil está en el menú').toBeVisible();
        await expect(header.menuAdministracion, 'Un jugador no ve Administración').toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(header.menuCuenta, 'Escape cierra el menú').toHaveCount(0);
        await expect(header.botonCuenta, 'El foco vuelve al avatar').toBeFocused();
      });
    });
  });
});

test('Administración solo aparece para un admin', async ({ page }) => {
  const header = new HeaderPage(page);
  const admin = new AdministracionPage(page);

  await test.step('el menú de la cuenta ofrece Administración y no Mi perfil', async () => {
    await admin.goto();
    await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
    await page.waitForURL('**/administracion', { waitUntil: 'domcontentloaded' });
    await header.waitForCuenta();
    await expect(header.botonCuenta, 'El admin también tiene el botón de cuenta').toBeVisible();
    await header.abrirMenu();
    await expect(header.menuReglas, 'Reglas está en el menú').toBeVisible();
    await expect(header.menuAdministracion, 'El admin ve Administración').toBeVisible();
    await expect(header.menuMiPerfil, 'El admin no ve Mi perfil').toHaveCount(0);
    await expect(header.selectorTema, 'El tema está en el menú de la cuenta').toBeVisible();
    await expect(page.getByTestId('menuButton'), 'No hay pestaña Más').toHaveCount(0);
    await page.keyboard.press('Escape');
  });
});

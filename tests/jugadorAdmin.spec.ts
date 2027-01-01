import { expect, test, type Page } from '@playwright/test';
import { ESPERA_REFRESCO_PERFIL_MS } from '@/lib/refrescoPerfil';
import { borrarFila, crearPartidoDePrueba } from './helpers/partidoDePrueba';
import { adminHeaders, adminRest } from './helpers/adminRest';
import { aplicarSesion } from './helpers/sesionNavegador';
import { irA } from './helpers/irA';
import { cuentaJugadorPrincipal, cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import { AdministracionPage, HeaderPage, PerfilPage } from './pageobjects';

const cuentaJugador = cuentaJugadorPrincipal();

type Fichas = {
  marca: string;
  propioId: number;
  otroId: number;
  sueltoId: number;
  userPropio: string;
  userOtro: string;
  nombrePropio: string;
  nombreOtro: string;
  nombreSuelto: string;
};

let fichas: Fichas;

function supabaseUrl() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error('Falta NEXT_PUBLIC_SUPABASE_URL');
  return url;
}

function anonKey() {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) throw new Error('Falta NEXT_PUBLIC_SUPABASE_ANON_KEY');
  return key;
}

async function altaCuenta(email: string, password: string): Promise<string> {
  const response = await fetch(`${supabaseUrl()}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: anonKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await response.json().catch(() => ({}));
  const id = body?.user?.id ?? body?.id;
  if (!response.ok || typeof id !== 'string') {
    throw new Error(`No se pudo crear la cuenta de prueba (${response.status})`);
  }
  return id;
}

async function altaFicha(nombre: string): Promise<number> {
  const response = await adminRest('/rest/v1/jugadores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      nombre,
      dorsal: 1,
      posicion_principal: 'defensa',
      nivel: 'paquete',
    }),
  });
  if (!response.ok) {
    throw new Error(`No se pudo crear la ficha (${response.status})`);
  }
  const rows = await response.json() as { id: number }[];
  if (!rows[0]) throw new Error('La ficha no devolvió id');
  const gruposRes = await adminRest('/rest/v1/grupos?select=id&slug=eq.ex-compis-uni');
  const grupos = await gruposRes.json() as { id: number }[];
  const miembro = await adminRest('/rest/v1/grupo_miembros', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ grupo_id: grupos[0].id, jugador_id: rows[0].id, rol: 'jugador', activo: true }),
  });
  if (!miembro.ok) throw new Error(`No se pudo meter la ficha en el grupo (${miembro.status})`);
  return rows[0].id;
}

async function vincular(id: number, userId: string) {
  const response = await adminRest(`/rest/v1/jugadores?id=eq.${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: userId }),
  });
  if (!response.ok) {
    throw new Error(`No se pudo vincular la ficha (${response.status})`);
  }
}

async function fijarAdmin(id: number, esAdmin: boolean) {
  const response = await fetch(`${supabaseUrl()}/rest/v1/rpc/admin_set_jugador_admin`, {
    method: 'POST',
    headers: await adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ p_jugador_id: id, p_es_admin: esAdmin }),
  });
  if (!response.ok) {
    throw new Error(`No se pudo fijar el permiso (${response.status})`);
  }
}

async function borrarCuenta(userId: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return;
  await fetch(`${supabaseUrl()}/auth/v1/admin/users/${userId}`, {
    method: 'DELETE',
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
}

async function borrarFicha(id: number) {
  await adminRest(`/rest/v1/jugadores?id=eq.${id}`, { method: 'DELETE' });
}

async function entrarAdmin(page: Page) {
  const admin = new AdministracionPage(page);
  await admin.goto();
  await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
  await page.waitForURL('**/administracion');
  return admin;
}

async function abrirEdicion(page: Page, nombre: string) {
  const admin = new AdministracionPage(page);
  await admin.abrirPlantilla();
  await admin.inputBuscarJugador.fill(nombre);
  const fila = page.getByTestId('filaJugadorAdmin').filter({ hasText: nombre });
  await expect(fila, 'La búsqueda deja la ficha creada en el listado').toHaveCount(1);
  await fila.getByTestId('editarJugador').click();
  await expect(page.getByTestId('formEditarJugador'), 'El formulario de edición está abierto').toBeVisible();
  return fila;
}

test.describe.serial('jugador administrador', () => {
  test.setTimeout(120000);

  test.beforeAll(async () => {
    const marca = String(Date.now());
    const password = 'password123';
    const nombrePropio = `Permiso ${marca} A`;
    const nombreOtro = `Permiso ${marca} B`;
    const nombreSuelto = `Permiso ${marca} C`;
    const userPropio = await altaCuenta(`permiso-${marca}-a@futbolegas.com`, password);
    const userOtro = await altaCuenta(`permiso-${marca}-b@futbolegas.com`, password);
    const propioId = await altaFicha(nombrePropio);
    const otroId = await altaFicha(nombreOtro);
    const sueltoId = await altaFicha(nombreSuelto);
    await vincular(propioId, userPropio);
    await vincular(otroId, userOtro);
    fichas = {
      marca,
      propioId,
      otroId,
      sueltoId,
      userPropio,
      userOtro,
      nombrePropio,
      nombreOtro,
      nombreSuelto,
    };
  });

  test.afterAll(async () => {
    if (!fichas) return;
    await fijarAdmin(fichas.propioId, false).catch(() => undefined);
    await fijarAdmin(fichas.otroId, false).catch(() => undefined);
    await borrarFicha(fichas.propioId);
    await borrarFicha(fichas.otroId);
    await borrarFicha(fichas.sueltoId);
    await borrarCuenta(fichas.userPropio);
    await borrarCuenta(fichas.userOtro);
  });

  test('el admin principal asigna y quita el permiso, y el update directo no vale', async ({ page }) => {
    const admin = await entrarAdmin(page);

    await test.step('una ficha sin cuenta no puede ser administrador', async () => {
      const fila = await abrirEdicion(page, fichas.nombreSuelto);
      await expect(fila.getByTestId('pillAdmin'), 'Sin permiso no hay pill').toHaveCount(0);
      await expect(page.getByTestId('notaPermisoSinCuenta'), 'La nota pide una cuenta vinculada').toHaveText(
        'Necesita cuenta vinculada para ser administrador',
      );
      await expect(page.getByTestId('buttonHacerAdministrador'), 'El control está desactivado').toBeDisabled();
    });

    await test.step('asigna y quita el permiso de un jugador vinculado', async () => {
      const fila = await abrirEdicion(page, fichas.nombreOtro);
      await expect(fila.getByTestId('cuentaVinculada'), 'La ficha muestra la cuenta vinculada').toBeVisible();
      await expect(fila.getByTestId('pillAdmin'), 'Todavía no es admin').toHaveCount(0);
      await page.getByTestId('buttonHacerAdministrador').click();
      await expect(page.getByTestId('confirmacionPermiso'), 'La confirmación es inline').toContainText(fichas.nombreOtro);
      await page.getByTestId('buttonConfirmarPermiso').click();
      await expect(page.getByText(`${fichas.nombreOtro} ahora es administrador`), 'El aviso nombra a la ficha').toBeVisible();
      await expect(fila.getByTestId('pillAdmin'), 'La fila marca Admin').toBeVisible();

      await page.getByTestId('buttonQuitarAdministrador').click();
      await page.getByTestId('buttonConfirmarPermiso').click();
      await expect(page.getByText(`${fichas.nombreOtro} ya no es administrador`), 'Quitar también avisa').toBeVisible();
      await expect(fila.getByTestId('pillAdmin'), 'La pill desaparece').toHaveCount(0);
    });

    await test.step('el anon key y un update directo no cambian es_admin', async () => {
      const anon = await fetch(`${supabaseUrl()}/rest/v1/jugadores?select=es_admin&id=eq.${fichas.otroId}`, {
        headers: { apikey: anonKey(), Authorization: `Bearer ${anonKey()}` },
      });
      expect(anon.ok, 'anon no puede leer es_admin').toBeFalsy();

      const directo = await adminRest(`/rest/v1/jugadores?id=eq.${fichas.otroId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ es_admin: true }),
      });
      expect(directo.ok, 'Un UPDATE directo de es_admin no está permitido').toBeFalsy();
      await admin.abrirPartido();
    });
  });

  test('un jugador normal recibe 403 al cambiar permisos', async ({ page }) => {
    await aplicarSesion(page, cuentaJugadorSinAdmin().email, cuentaJugadorSinAdmin().password);
    const respuesta = await page.request.patch(`/api/admin/jugadores/${fichas.otroId}/admin`, {
      data: { es_admin: true },
    });
    expect(respuesta.status(), 'Un jugador sin permiso no cambia roles').toBe(403);
  });

  test('el menú refleja el rol al volver a primer plano y al abrirlo, sin recargar', async ({ page }) => {
    test.setTimeout(90000);
    await fijarAdmin(fichas.propioId, false);
    await aplicarSesion(page, `permiso-${fichas.marca}-a@futbolegas.com`, 'password123');
    const header = new HeaderPage(page);
    await irA(page, '/');
    await expect(page, 'Sigue en el inicio').toHaveURL(/\/$/);

    await test.step('abrir el menú enseña el rol nuevo sin recargar', async () => {
      await header.abrirMenu();
      await expect(header.menuAdministracion, 'Todavía no es administrador').toHaveCount(0);
      await header.botonCuenta.click();
      await expect(header.menuCuenta, 'El menú se cierra').toHaveCount(0);

      await fijarAdmin(fichas.propioId, true);
      await header.abrirMenu();
      await expect(header.menuAdministracion, 'Al abrir el menú ya aparece Administración').toBeVisible();
      await expect(page, 'No hubo navegación').toHaveURL(/\/$/);
      await header.botonCuenta.click();
      await expect(header.menuCuenta, 'El menú se vuelve a cerrar').toHaveCount(0);
    });

    await test.step('volver a primer plano quita Administración si el rol ya no está', async () => {
      await fijarAdmin(fichas.propioId, false);
      await page.waitForTimeout(ESPERA_REFRESCO_PERFIL_MS + 300);
      await page.evaluate(() => {
        window.dispatchEvent(new Event('focus'));
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect(header.cuenta, 'El header deja de marcar admin sin recargar').toHaveAttribute('data-es-admin', 'false');
      await header.abrirMenu();
      await expect(header.menuAdministracion, 'El menú ya no ofrece Administración').toHaveCount(0);
      await expect(page, 'La página no se recargó').toHaveURL(/\/$/);
    });
  });

  test('el jugador-admin gestiona, no quita a otro admin y puede dejar el rol', async ({ page }) => {
    await fijarAdmin(fichas.propioId, true);
    await fijarAdmin(fichas.otroId, false);
    const password = 'password123';
    await aplicarSesion(page, `permiso-${fichas.marca}-a@futbolegas.com`, password);
    const header = new HeaderPage(page);
    const perfil = new PerfilPage(page);

    await test.step('tiene Mi perfil y Administración, y entra en las pantallas de jugador y de admin', async () => {
      await irA(page, '/');
      await header.abrirMenu();
      await expect(header.menuMiPerfil, 'El jugador-admin ve Mi perfil').toBeVisible();
      await expect(header.menuAdministracion, 'El jugador-admin ve Administración').toBeVisible();

      await irA(page, '/mi-perfil');
      await expect(perfil.titulo, 'Mi perfil sigue siendo suyo').toBeVisible();
      await expect(page, 'No lo echa a Administración').not.toHaveURL(/\/administracion/);

      await irA(page, '/proximoPartido');
      await expect(page.getByTestId('proximo-partido'), 'El próximo partido carga').toBeVisible();
      await expect(page.getByTestId('sin-ficha'), 'Puede apuntarse: tiene ficha').toHaveCount(0);
      await expect(page, 'Sigue en el próximo partido').toHaveURL(/\/proximoPartido/);

      const partido = await crearPartidoDePrueba(page);
      try {
        await irA(page, `/armarEquipos/${partido.id}`);
        await expect(page.getByTestId('armar-equipos-heading'), 'Puede armar equipos').toBeVisible();
      } finally {
        await borrarFila('partidos', partido.id);
      }

      await irA(page, '/administracion');
      await expect(page.getByTestId('tituloAdministracion'), 'Entra en Administración').toBeVisible();
    });

    await test.step('hace admin a otro jugador y no puede quitárselo', async () => {
      await abrirEdicion(page, fichas.nombreOtro);
      await page.getByTestId('buttonHacerAdministrador').click();
      await page.getByTestId('buttonConfirmarPermiso').click();
      await expect(page.getByText(`${fichas.nombreOtro} ahora es administrador`), 'El alta avisa').toBeVisible();
      await expect(page.getByTestId('notaSoloPrincipal'), 'No puede quitar a otro admin').toHaveText(
        'Solo el administrador principal puede quitar este permiso',
      );
      await expect(page.getByTestId('buttonQuitarAdministrador'), 'No hay botón de quitar').toHaveCount(0);

      const revocar = await page.request.patch(`/api/admin/jugadores/${fichas.otroId}/admin`, {
        data: { es_admin: false },
      });
      expect(revocar.status(), 'La API también rechaza quitar a otro admin').toBe(403);
    });

    await test.step('se quita el permiso y pierde Administración', async () => {
      await abrirEdicion(page, fichas.nombrePropio);
      await page.getByTestId('buttonDejarDeSerAdministrador').click();
      await expect(page.getByTestId('confirmacionPermiso'), 'La confirmación avisa de la pérdida inmediata').toContainText(
        'Perderás el acceso a Administración al instante.',
      );
      await page.getByTestId('buttonConfirmarPermiso').click();
      await expect(page.getByText('Ya no eres administrador'), 'El aviso confirma que dejó el rol').toBeVisible();
      await expect(page, 'Vuelve a Mi perfil').toHaveURL(/\/mi-perfil/, { timeout: 15000 });
      await expect(perfil.titulo, 'Mi perfil está disponible').toBeVisible();

      await irA(page, '/administracion');
      await expect(page, 'Administración ya no le deja entrar').toHaveURL(/\/mi-perfil/);
      await header.abrirMenu();
      await expect(header.menuMiPerfil, 'Sigue viendo Mi perfil').toBeVisible();
      await expect(header.menuAdministracion, 'Ya no ve Administración').toHaveCount(0);
    });
  });

  test('el superadmin sin jugador sigue yendo a Administración', async ({ page }) => {
    const header = new HeaderPage(page);
    await entrarAdmin(page);
    await header.abrirMenu();
    await expect(header.menuAdministracion, 'El admin principal ve Administración').toBeVisible();
    await expect(header.menuMiPerfil, 'Sin ficha no ve Mi perfil').toHaveCount(0);
    await irA(page, '/mi-perfil');
    await expect(page, 'Mi perfil lo devuelve a Administración').toHaveURL(/\/administracion/);
    await expect(page.getByTestId('tituloAdministracion'), 'Sigue en Administración').toBeVisible();
  });
});

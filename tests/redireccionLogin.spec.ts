import { expect, test, type Page } from '@playwright/test';
import { destinoTrasLogin, esPrimerAcceso, faltaPosicionPrincipal, META_YA_ACCEDIO, rutaInterna } from '@/lib/destinoLogin';
import { esAdmin, isAdminAccessToken, isAdminUser } from '@/lib/roles';
import { adminRest } from './helpers/adminRest';
import { irA } from './helpers/irA';
import { cuentaJugadorSecundario } from './helpers/cuentasJugador';
import { AccesoJugadoresPage, ClasificacionPage, HeaderPage, HomePage, PerfilPage } from './pageobjects';

const cuenta = cuentaJugadorSecundario();

type PerfilGuardado = {
  id: number;
  posicion_principal: string | null;
  posicion_alternativa: string | null;
  nivel: string | null;
};

function jwtDePrueba(payload: object) {
  const parte = (valor: object) => Buffer.from(JSON.stringify(valor)).toString('base64url');
  return `${parte({ alg: 'none', typ: 'JWT' })}.${parte(payload)}.firma`;
}

async function perfilVinculado(): Promise<PerfilGuardado> {
  const response = await adminRest(
    '/rest/v1/jugadores?select=id,posicion_principal,posicion_alternativa,nivel&user_id=not.is.null&order=id.asc&limit=2'
  );
  if (!response.ok) {
    throw new Error(`No se pudo leer el perfil de prueba (${response.status})`);
  }
  const rows = await response.json();
  if (!rows[1]) {
    throw new Error('No hay segundo jugador de prueba vinculado');
  }
  return rows[1];
}

async function guardarPerfil(perfil: PerfilGuardado) {
  const response = await adminRest(`/rest/v1/jugadores?id=eq.${perfil.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({
      posicion_principal: perfil.posicion_principal,
      posicion_alternativa: perfil.posicion_alternativa,
      nivel: perfil.nivel,
    }),
  });
  if (!response.ok) {
    throw new Error(`No se pudo restaurar el perfil (${response.status}) ${await response.text()}`);
  }
}

async function marcarYaAccedio(email: string, password: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const headers = { apikey: anon, 'Content-Type': 'application/json' };
  const verified = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ email, password }),
  });
  if (!verified.ok) {
    throw new Error(`No se pudo preparar el acceso (${verified.status}) ${await verified.text()}`);
  }
  const session = await verified.json();
  const update = await fetch(`${base}/auth/v1/user`, {
    method: 'PUT',
    headers: { ...headers, Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ data: { [META_YA_ACCEDIO]: true } }),
  });
  if (!update.ok) {
    throw new Error(`No se pudo marcar el acceso previo (${update.status}) ${await update.text()}`);
  }
}

function esInicio(pathname: string) {
  return pathname === '/' || /^\/g\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pathname);
}

async function menuCerrado(page: Page) {
  const header = new HeaderPage(page);
  await header.waitForCuenta();
  await expect(header.botonCuenta, 'La sesión muestra el avatar').toBeVisible();
  await expect(header.botonCuenta, 'El menú del avatar llega cerrado').toHaveAttribute('aria-expanded', 'false');
  await expect(header.menuCuenta, 'La hoja del menú no está abierta').toHaveCount(0);
}

test('la redirección solo acepta rutas internas', async () => {
  await test.step('rechaza urls externas y de acceso', async () => {
    expect(rutaInterna('/clasificacion'), 'La clasificación es interna').toBe('/clasificacion');
    expect(rutaInterna('/clasificacion?temporada=2'), 'Conserva la consulta interna').toBe('/clasificacion?temporada=2');
    expect(rutaInterna('/'), 'El inicio es interno').toBe('/');
    expect(rutaInterna('https://evil.example/phish'), 'Una url absoluta se ignora').toBeNull();
    expect(rutaInterna('//evil.example'), 'Una url protocol-relative se ignora').toBeNull();
    expect(rutaInterna('/\\evil.example'), 'Una barra invertida se ignora').toBeNull();
    expect(rutaInterna('/%2F%2Fevil.example'), 'Una barra codificada se ignora').toBeNull();
    expect(rutaInterna('javascript:alert(1)'), 'Un esquema se ignora').toBeNull();
    expect(rutaInterna('/acceso-jugadores'), 'No vuelve al propio acceso').toBeNull();
    expect(rutaInterna('/login?next=/admin'), 'No vuelve al login').toBeNull();
    expect(rutaInterna(''), 'Sin valor no hay destino').toBeNull();
  });

  await test.step('el primer acceso y la posición mandan sobre next', async () => {
    expect(faltaPosicionPrincipal(null), 'Null es posición pendiente').toBe(true);
    expect(faltaPosicionPrincipal(''), 'Vacía es posición pendiente').toBe(true);
    expect(faltaPosicionPrincipal('Sin indicar'), 'Sin indicar es posición pendiente').toBe(true);
    expect(faltaPosicionPrincipal('defensa'), 'Una posición real no está pendiente').toBe(false);
    expect(esPrimerAcceso({ user_metadata: {} }), 'Sin marca es el primer acceso').toBe(true);
    expect(esPrimerAcceso({ user_metadata: { [META_YA_ACCEDIO]: true } }), 'Con marca ya no es el primer acceso').toBe(false);
    expect(
      destinoTrasLogin({ esAdmin: true, primerAcceso: true, faltaPosicion: true, next: '/clasificacion' }),
      'Un next interno accesible manda al admin a esa pantalla',
    ).toBe('/clasificacion');
    expect(
      destinoTrasLogin({ esAdmin: true, primerAcceso: true, faltaPosicion: true, next: null }),
      'Sin next el admin va a administración',
    ).toBe('/administracion');
    expect(
      destinoTrasLogin({ esAdmin: true, primerAcceso: false, faltaPosicion: false, next: '/mi-perfil' }),
      'Sin ficha, el admin no cae en Mi perfil',
    ).toBe('/administracion');
    expect(
      destinoTrasLogin({ esAdmin: true, primerAcceso: false, faltaPosicion: false, sinJugador: false, next: '/mi-perfil' }),
      'Con ficha, el admin puede volver a Mi perfil',
    ).toBe('/mi-perfil');
    expect(
      destinoTrasLogin({ esAdmin: true, primerAcceso: false, faltaPosicion: false, sinJugador: false, next: null }),
      'Un jugador-admin sin next vuelve al inicio',
    ).toBe('/');
    expect(
      destinoTrasLogin({ esAdmin: true, primerAcceso: false, faltaPosicion: false, sinJugador: false, next: '/clasificacion' }),
      'Un jugador-admin respeta un next interno',
    ).toBe('/clasificacion');
    expect(
      destinoTrasLogin({ esAdmin: true, primerAcceso: true, faltaPosicion: false, sinJugador: false, next: '/clasificacion' }),
      'El primer acceso de un jugador-admin abre Mi perfil',
    ).toBe('/mi-perfil');
    expect(
      destinoTrasLogin({ esAdmin: true, primerAcceso: false, faltaPosicion: false, next: 'https://evil.example' }),
      'Un next externo no saca al admin de la app',
    ).toBe('/administracion');
    const tokenAdmin = jwtDePrueba({ app_metadata: { role: 'admin' } });
    const tokenJugador = jwtDePrueba({ app_metadata: { provider: 'email' } });
    expect(isAdminAccessToken(tokenAdmin), 'El JWT con rol admin cuenta como admin').toBe(true);
    expect(isAdminAccessToken(tokenJugador), 'Un JWT sin rol admin no cuenta').toBe(false);
    expect(isAdminUser({ app_metadata: { role: 'admin' } }), 'El usuario de Auth con rol admin cuenta').toBe(true);
    expect(
      esAdmin({ app_metadata: { provider: 'email' } }, tokenAdmin),
      'Si la cookie pierde app_metadata, el JWT sigue marcando al admin',
    ).toBe(true);
    expect(esAdmin({ app_metadata: { role: 'admin' } }, null), 'El usuario basta si no hay token').toBe(true);
    expect(esAdmin({ app_metadata: {} }, tokenJugador), 'Un jugador no pasa por ninguna de las dos vías').toBe(false);
    expect(
      destinoTrasLogin({ esAdmin: false, primerAcceso: true, faltaPosicion: false, next: '/clasificacion' }),
      'El primer acceso va al perfil',
    ).toBe('/mi-perfil');
    expect(
      destinoTrasLogin({ esAdmin: false, primerAcceso: false, faltaPosicion: true, next: '/clasificacion' }),
      'Sin posición principal va al perfil',
    ).toBe('/mi-perfil');
    expect(
      destinoTrasLogin({ esAdmin: false, primerAcceso: false, faltaPosicion: false, next: 'https://evil.example' }),
      'Sin next válido va al inicio',
    ).toBe('/');
    expect(
      destinoTrasLogin({ esAdmin: false, primerAcceso: false, faltaPosicion: false, next: '/clasificacion' }),
      'Con perfil completo vuelve al origen',
    ).toBe('/clasificacion');
  });
});

test.describe.serial('vuelta tras entrar', () => {
  let original: PerfilGuardado;

  test.beforeAll(async () => {
    original = await perfilVinculado();
    if (faltaPosicionPrincipal(original.posicion_principal)) {
      throw new Error('El jugador de este recorrido necesita posición principal en la base');
    }
    await marcarYaAccedio(cuenta.email, cuenta.password);
  });

  test.afterAll(async () => {
    if (original) await guardarPerfil(original);
  });

  test('sin posición principal llega a Mi perfil, guarda y el banner se va', async ({ page }) => {
    const acceso = new AccesoJugadoresPage(page);
    const perfil = new PerfilPage(page);
    const clasificacion = new ClasificacionPage(page);

    try {
      await guardarPerfil({ ...original, posicion_principal: null });

      await test.step('aunque el origen sea la clasificación, abre Mi perfil con el banner y el menú cerrado', async () => {
        await clasificacion.goto();
        await expect(page, 'Sin sesión la clasificación pide entrar').toHaveURL(/\/acceso-jugadores\?next=/);
        await acceso.waitForInteractive();
        await acceso.entrar(cuenta.email, cuenta.password);
        await page.waitForURL((url) => url.pathname === '/mi-perfil' || url.pathname.endsWith('/mi-perfil'), { waitUntil: 'domcontentloaded' });
        await perfil.isReady();
        await menuCerrado(page);
        await expect(perfil.bannerPosicion, 'El banner es un estado').toHaveAttribute('role', 'status');
        await expect(perfil.bannerPosicion, 'El banner pide completar la posición').toContainText(
          'Completa tu perfil para que el equipo sepa dónde juegas',
        );
        const banner = await perfil.bannerPosicion.boundingBox();
        const campo = await perfil.selectPosicionPrincipal.boundingBox();
        expect(banner, 'El banner tiene caja').not.toBeNull();
        expect(campo, 'El formulario tiene caja').not.toBeNull();
        expect(banner!.y, 'El banner queda arriba del formulario').toBeLessThan(campo!.y);
      });

      await test.step('al guardar con posición el banner desaparece y se confirma el perfil', async () => {
        const alternativa = await perfil.selectPosicionAlternativa.inputValue();
        const principal = alternativa === 'defensa' ? 'delantero' : 'defensa';
        await perfil.selectPosicionPrincipal.selectOption(principal);
        await expect(perfil.bannerPosicion, 'Elegir la posición no quita el banner antes de guardar').toBeVisible();
        await perfil.buttonGuardar.click();
        await expect(page.getByText('Perfil actualizado'), 'Reutiliza el toast de perfil guardado').toBeVisible();
        await expect(perfil.bannerPosicion, 'El banner desaparece al guardar la posición').toHaveCount(0);
        await expect(perfil.selectPosicionPrincipal, 'La posición queda indicada').toHaveValue(principal);
      });
    } finally {
      await guardarPerfil(original);
    }
  });

  test('con el perfil completo vuelve a la clasificación', async ({ page }) => {
    const acceso = new AccesoJugadoresPage(page);
    const clasificacion = new ClasificacionPage(page);

    await test.step('Entrar desde la clasificación recuerda esa ruta', async () => {
      await irA(page, '/clasificacion');
      await expect(page, 'El acceso recibe la clasificación como origen').toHaveURL(/\/acceso-jugadores\?next=(%2Fclasificacion|\/clasificacion)(?:&|$)/);
      await acceso.waitForInteractive();
    });

    await test.step('tras entrar vuelve a la clasificación con el menú cerrado', async () => {
      await acceso.entrar(cuenta.email, cuenta.password);
      await page.waitForURL((url) => url.pathname === '/clasificacion' || url.pathname.endsWith('/clasificacion'), { waitUntil: 'domcontentloaded' });
      await clasificacion.isReady();
      await menuCerrado(page);
      await expect(page.getByTestId('bannerPosicionPrincipal'), 'El perfil completo no muestra el banner').toHaveCount(0);
    });
  });

  test('sin pantalla de origen va a Inicio', async ({ page }) => {
    const acceso = new AccesoJugadoresPage(page);
    const home = new HomePage(page);

    await test.step('el acceso directo no trae next y acaba en Inicio', async () => {
      await acceso.goto();
      await expect(page, 'No hay pantalla de origen').toHaveURL(/\/acceso-jugadores$/);
      await acceso.entrar(cuenta.email, cuenta.password);
      await page.waitForURL((url) => esInicio(url.pathname), { waitUntil: 'domcontentloaded' });
      await home.isReady();
      await menuCerrado(page);
    });
  });

  test('un next externo se ignora', async ({ page }) => {
    const acceso = new AccesoJugadoresPage(page);
    const home = new HomePage(page);

    await test.step('durante el login, una url absoluta no saca de la app', async () => {
      await page.goto(`/acceso-jugadores?next=${encodeURIComponent('https://evil.example/phish')}`);
      await acceso.waitForInteractive();
      await acceso.entrar(cuenta.email, cuenta.password);
      await page.waitForURL((url) => esInicio(url.pathname), { waitUntil: 'domcontentloaded' });
      await home.isReady();
      expect(new URL(page.url()).hostname, 'El host sigue siendo el de la app').not.toContain('evil.example');
      await menuCerrado(page);
    });

    await test.step('con la sesión abierta, una url protocol-relative también se ignora', async () => {
      await irA(page, `/acceso-jugadores?next=${encodeURIComponent('//evil.example')}`);
      await page.waitForURL((url) => esInicio(url.pathname), { waitUntil: 'domcontentloaded' });
      await home.isReady();
      expect(new URL(page.url()).hostname, 'El host sigue siendo el de la app').not.toContain('evil.example');
      await menuCerrado(page);
    });
  });
});

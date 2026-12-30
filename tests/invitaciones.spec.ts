import { createHash, randomBytes } from 'crypto';
import { expect, test } from '@playwright/test';
import { adminRest } from './helpers/adminRest';
import { cuentaJugadorPrincipal, cuentaJugadorSinFicha, nombreCuentaNueva } from './helpers/cuentasJugador';
import { esperarSesionAsentada } from './helpers/esperarSesionAsentada';
import { AccesoJugadoresPage, AdministracionPage } from './pageobjects';

const WHATSAPP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/24.1.0';

function tokenNuevo() {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  return { token, tokenHash };
}

async function guardarInvitacion(opciones: {
  jugadorId?: number | null;
  caducaEnMs: number;
  usada?: boolean;
}) {
  const { token, tokenHash } = tokenNuevo();
  const response = await adminRest('/rest/v1/invitaciones', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({
      token_hash: tokenHash,
      jugador_id: opciones.jugadorId ?? null,
      expires_at: new Date(Date.now() + opciones.caducaEnMs).toISOString(),
      used_at: opciones.usada ? new Date().toISOString() : null,
    }),
  });
  if (!response.ok) {
    throw new Error(`No se pudo guardar la invitación (${response.status}) ${await response.text()}`);
  }
  return { token, tokenHash };
}

async function usada(tokenHash: string): Promise<boolean> {
  const response = await adminRest(`/rest/v1/invitaciones?select=used_at&token_hash=eq.${tokenHash}`);
  if (!response.ok) throw new Error(`No se pudo leer la invitación (${response.status})`);
  const rows = await response.json() as { used_at: string | null }[];
  return Boolean(rows[0]?.used_at);
}

async function idDeCuenta(email: string, password: string): Promise<string> {
  const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error(`No se pudo abrir la cuenta de prueba (${response.status})`);
  const body = await response.json() as { access_token?: string };
  const parte = body.access_token?.split('.')[1];
  if (!parte) throw new Error('La cuenta de prueba no trajo token');
  const payload = JSON.parse(Buffer.from(parte, 'base64url').toString('utf8')) as { sub?: string };
  if (!payload.sub) throw new Error('La cuenta de prueba no trae sub');
  return payload.sub;
}

async function desvincular(userId: string) {
  const response = await adminRest(`/rest/v1/jugadores?user_id=eq.${userId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: null }),
  });
  if (!response.ok) {
    throw new Error(`No se pudo desvincular (${response.status}) ${await response.text()}`);
  }
}

async function crearFicha(nombre: string) {
  const dorsal = 1000 + (Date.now() % 8000);
  const response = await adminRest('/rest/v1/jugadores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      nombre,
      dorsal,
      posicion_principal: 'defensa',
      nivel: 'paquete',
    }),
  });
  if (!response.ok) throw new Error(`No se pudo crear la ficha (${response.status}) ${await response.text()}`);
  const rows = await response.json() as { id: number; nombre: string; dorsal: number }[];
  return rows[0];
}

test('el acceso muestra Google, respeta next y no pide teléfono', async ({ page }) => {
  const acceso = new AccesoJugadoresPage(page);

  await test.step('la pantalla sigue la guía de marca y no menciona el teléfono', async () => {
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await acceso.goto();
    await expect(acceso.escudo, 'El escudo de Futbolegas está visible').toBeVisible();
    await expect(acceso.titulo, 'El título es el de Futbolegas').toHaveText('Entrar a Futbolegas');
    await expect(acceso.subtitulo, 'El subtítulo explica para qué sirve Google').toHaveText(
      'Usa tu cuenta de Google para apuntarte a los partidos y gestionar tu perfil',
    );
    await expect(acceso.botonGoogle, 'El botón oficial está visible').toHaveText('Entrar con Google');
    await expect(acceso.notaPrimeraVez, 'La primera vez invita a entrar con Google y crear el grupo').toContainText('crea tu grupo');
    await expect(page.getByTestId('inputTelefonoJugador'), 'No hay campo de teléfono').toHaveCount(0);
    await expect(page.getByText(/sms|otp/i), 'No queda rastro de SMS ni OTP').toHaveCount(0);
    const fondo = await acceso.botonGoogle.evaluate((elemento) => getComputedStyle(elemento).backgroundColor);
    const alto = await acceso.botonGoogle.evaluate((elemento) => getComputedStyle(elemento).minHeight);
    expect(fondo, 'En claro el fondo del botón es blanco').toBe('rgb(255, 255, 255)');
    expect(alto, 'El botón mide al menos 48 px').toBe('48px');
    await expect(acceso.botonGoogle.locator('svg path').first(), 'El logo conserva el rojo oficial').toHaveAttribute('fill', '#EA4335');
    await expect(acceso.botonGoogle, 'El modo oscuro tiene los colores de la guía').toHaveClass(/dark:bg-\[#131314\]/);
  });

  await test.step('un next interno viaja al callback y uno externo no', async () => {
    await page.route('**/auth/v1/authorize**', (route) => route.abort());
    await page.goto(`/acceso-jugadores?next=${encodeURIComponent('/clasificacion')}`);
    await acceso.waitForInteractive();
    const interna = page.waitForRequest((request) => request.url().includes('/auth/v1/authorize'));
    await acceso.botonGoogle.click();
    const peticionInterna = await interna;
    const destinoInterno = decodeURIComponent(peticionInterna.url());
    expect(destinoInterno, 'La vuelta pasa por el callback').toContain('/auth/callback');
    expect(destinoInterno, 'Conserva la clasificación como next').toContain('clasificacion');

    await page.goto(`/acceso-jugadores?next=${encodeURIComponent('https://evil.example/phish')}`);
    await acceso.waitForInteractive();
    const externa = page.waitForRequest((request) => request.url().includes('/auth/v1/authorize'));
    await acceso.botonGoogle.click();
    const peticionExterna = await externa;
    expect(decodeURIComponent(peticionExterna.url()), 'Un next externo no sale de la app').not.toContain('evil.example');
  });
});

test.describe('aviso en el navegador integrado', () => {
  test.use({ userAgent: WHATSAPP });

  test('WhatsApp pide abrir el enlace en Safari o Chrome', async ({ page }) => {
    await test.step('el acceso muestra el aviso y copia el enlace', async () => {
      await page.goto('/acceso-jugadores');
      await expect(page.getByTestId('avisoWebView'), 'El aviso nombra WhatsApp').toContainText(
        'Google no permite iniciar sesión desde WhatsApp. Abre este enlace en Safari o Chrome',
      );
      await page.getByTestId('botonCopiarEnlace').click();
      await expect(page.getByTestId('enlaceCopiado'), 'Copiar enlace confirma la acción').toHaveText('Enlace copiado');
    });

    await test.step('la invitación también muestra el aviso', async () => {
      const { token } = tokenNuevo();
      // La página de acceso puede seguir resolviendo la sesión. Otra pestaña
      // evita que esa navegación corte la de la invitación.
      const invitacion = await page.context().newPage();
      await invitacion.goto(`/invitacion/${token}`);
      await expect(invitacion.getByTestId('avisoWebView'), 'La invitación también avisa del navegador integrado').toBeVisible();
      await expect(invitacion.getByTestId('tituloUnirme'), 'Un token desconocido no es válido').toHaveText('Enlace no válido');
      await invitacion.close();
    });
  });
});

test('los estados de la invitación se distinguen antes de abrir Google', async ({ page }) => {
  await test.step('la personalizada válida nombra la ficha y el dorsal', async () => {
    const ficha = await crearFicha(`Invitado ${Date.now()}`);
    const { token, tokenHash } = await guardarInvitacion({ jugadorId: ficha.id, caducaEnMs: 2 * 24 * 60 * 60 * 1000 });
    await page.goto(`/invitacion/${token}`);
    await expect(page, 'La ruta antigua abre /unirme').toHaveURL(new RegExp(`/unirme/${token}`));
    await expect(page.getByTestId('fichaInvitacionUnirme'), 'La tarjeta nombra la ficha y el grupo').toContainText(ficha.nombre);
    await expect(page.getByTestId('botonRegistroUnirme'), 'Sin sesión invita a entrar con Google').toBeVisible();
    await expect(page.getByTestId('botonLoginUnirme'), 'Sin sesión invita a iniciar sesión').toBeVisible();
    expect(await usada(tokenHash), 'Abrir la página no consume el enlace').toBe(false);
    await adminRest(`/rest/v1/jugadores?id=eq.${ficha.id}`, { method: 'DELETE' });
  });

  await test.step('la genérica válida invita a crear la ficha', async () => {
    const { token } = await guardarInvitacion({ caducaEnMs: 2 * 24 * 60 * 60 * 1000 });
    await page.goto(`/invitacion/${token}`);
    await expect(page, 'La invitación genérica antigua abre /unirme').toHaveURL(new RegExp(`/unirme/${token}`));
    await expect(page.getByTestId('tituloUnirme'), 'La tarjeta muestra el grupo').toBeVisible();
    await expect(page.getByTestId('botonRegistroUnirme'), 'Sin sesión invita a entrar con Google').toBeVisible();
  });

  await test.step('una caducada ofrece volver al inicio', async () => {
    const { token } = await guardarInvitacion({ caducaEnMs: -60 * 1000 });
    await page.goto(`/invitacion/${token}`);
    await expect(page.getByTestId('tituloUnirme'), 'El título dice que caducó').toHaveText('Este enlace ha caducado');
    await expect(page.getByTestId('botonIrInicioUnirme'), 'El botón principal vuelve al inicio').toBeVisible();
    await expect(page.getByTestId('botonRegistroUnirme'), 'No se puede crear cuenta con un enlace caducado').toHaveCount(0);
  });

  await test.step('una ya usada ofrece entrar y volver al inicio', async () => {
    const { token } = await guardarInvitacion({ caducaEnMs: 60 * 60 * 1000, usada: true });
    await page.goto(`/invitacion/${token}`);
    await expect(page.getByTestId('tituloUnirme'), 'El título dice que ya se usó').toHaveText('Este enlace ya se ha utilizado');
    await expect(page.getByTestId('botonIrInicioUnirme'), 'Se puede volver al inicio').toBeVisible();
  });

  await test.step('un token desconocido no es válido', async () => {
    const { token } = tokenNuevo();
    await page.goto(`/invitacion/${token}`);
    await expect(page.getByTestId('tituloUnirme'), 'El título dice que el enlace no es válido').toHaveText('Enlace no válido');
    await expect(page.getByTestId('botonIrInicioUnirme'), 'Se puede volver al inicio').toBeVisible();
  });
});

test('una sesión ya vinculada no consume el enlace', async ({ page }) => {
  const cuenta = cuentaJugadorPrincipal();
  const acceso = new AccesoJugadoresPage(page);
  const { token, tokenHash } = await guardarInvitacion({ caducaEnMs: 2 * 24 * 60 * 60 * 1000 });

  await test.step('entra el jugador que ya tiene ficha', async () => {
    await acceso.goto();
    await acceso.entrar(cuenta.email, cuenta.password);
    await page.waitForURL((url) => url.pathname !== '/acceso-jugadores', { waitUntil: 'domcontentloaded' });
    await esperarSesionAsentada(page);
  });

  await test.step('la invitación avisa y sigue sin usarse', async () => {
    const ficha = await adminRest('/rest/v1/jugadores?select=nombre&user_id=not.is.null&order=id.asc&limit=1');
    const filas = await ficha.json() as { nombre: string }[];
    await page.goto(`/invitacion/${token}`);
    await expect(page.getByTestId('botonUnirmeGrupo').or(page.getByTestId('botonIrAlGrupoUnirme')), 'Con cuenta ofrece unirse o ir al grupo').toBeVisible();
    expect(await usada(tokenHash), 'Abrir el enlace no lo consume').toBe(false);
  });
});

test.describe.serial('consumo y rechazo con la cuenta sin ficha', () => {
  const cuenta = cuentaJugadorSinFicha();
  let userId = '';

  test.beforeAll(async () => {
    userId = await idDeCuenta(cuenta.email, cuenta.password);
    await desvincular(userId);
  });

  test.afterAll(async () => {
    if (!userId) return;
    await desvincular(userId);
    await adminRest(
      `/rest/v1/jugadores?nombre=eq.${encodeURIComponent(nombreCuentaNueva())}&user_id=is.null`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
    );
  });

  test('una cuenta sin ficha ni invitación completa el perfil', async ({ page }) => {
    const acceso = new AccesoJugadoresPage(page);

    await test.step('entrar sin invitación pide completar el perfil', async () => {
      await acceso.goto();
      await acceso.entrar(cuenta.email, cuenta.password);
      await page.waitForURL((url) => url.pathname === '/completar-perfil', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('tituloCompletarPerfil'), 'Pide el nombre para crear la ficha').toBeVisible();
      const perfil = await page.request.get('/api/perfil');
      expect(perfil.status(), 'Todavía no hay ficha').toBe(404);
    });
  });

  test('la invitación personalizada vincula la ficha existente', async ({ page }) => {
    const ficha = await crearFicha(`Vinculo ${Date.now()}`);
    const { token, tokenHash } = await guardarInvitacion({ jugadorId: ficha.id, caducaEnMs: 2 * 24 * 60 * 60 * 1000 });
    const acceso = new AccesoJugadoresPage(page);

    await test.step('la cuenta de prueba consume el enlace y conserva el nombre de la ficha', async () => {
      await page.goto(`/invitacion/${token}`);
      await acceso.entrar(cuenta.email, cuenta.password);
      await page.waitForURL((url) => url.pathname.startsWith('/unirme/'), { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('botonUnirmeGrupo'), 'Tras entrar pide unirse').toBeVisible();
      await page.getByTestId('botonUnirmeGrupo').click();
      await page.waitForURL((url) => url.pathname.startsWith('/g/'), { waitUntil: 'domcontentloaded' });
      await esperarSesionAsentada(page);
      await page.goto('/mi-perfil');
      await expect(page.getByTestId('perfilNombre'), 'Sigue el nombre de la ficha invitada').toHaveValue(ficha.nombre);
      expect(await usada(tokenHash), 'El enlace queda usado').toBe(true);
    });

    await desvincular(userId);
    await adminRest(`/rest/v1/jugadores?id=eq.${ficha.id}`, { method: 'DELETE' });
  });

  test('la invitación genérica crea la ficha y abre el perfil', async ({ page }) => {
    const { token, tokenHash } = await guardarInvitacion({ caducaEnMs: 2 * 24 * 60 * 60 * 1000 });

    await test.step('la callback de prueba consume el enlace y deja el banner', async () => {
      const sesion = await page.request.post('/api/auth/prueba', {
        data: { email: cuenta.email, password: cuenta.password, soloSesion: true },
      });
      expect(sesion.ok(), 'La cuenta de prueba abre sesión').toBeTruthy();
      const preparada = await page.request.post('/api/auth/invitacion', { data: { token } });
      expect(preparada.ok(), 'El token queda en una cookie').toBeTruthy();
      await page.goto('/auth/callback?prueba=1');
      await page.waitForURL((url) => url.pathname.startsWith('/unirme/'), { waitUntil: 'domcontentloaded' });
      await page.getByTestId('botonUnirmeGrupo').click();
      await page.waitForURL((url) => url.pathname.startsWith('/g/'), { waitUntil: 'domcontentloaded' });
      expect(await usada(tokenHash), 'El enlace genérico queda usado').toBe(true);
      await page.goto('/mi-perfil');
      await expect(page.getByTestId('perfilNombre'), 'El nombre sale de la cuenta').toHaveValue(nombreCuentaNueva());
      await expect(page.getByTestId('bannerPosicionPrincipal'), 'Falta la posición principal').toBeVisible();
    });

    await test.step('el nombre prellenado se puede editar', async () => {
      const editado = `${nombreCuentaNueva()} ${Date.now() % 1000}`;
      await page.getByTestId('perfilNombre').fill(editado);
      await page.getByTestId('selectPosicionPrincipal').selectOption('defensa');
      await page.getByTestId('buttonGuardarPerfil').click();
      await expect(page.getByText('Perfil actualizado'), 'El perfil se guarda').toBeVisible();
      await expect(page.getByTestId('bannerPosicionPrincipal'), 'El banner desaparece').toHaveCount(0);
      await expect(page.getByTestId('perfilNombre'), 'El nombre editado se queda').toHaveValue(editado);
    });
  });

  test('canjear la invitación deja editar el nombre y las posiciones', async ({ page }) => {
    const ficha = await crearFicha(`Canje ${Date.now()}`);
    const { token, tokenHash } = await guardarInvitacion({ jugadorId: ficha.id, caducaEnMs: 2 * 24 * 60 * 60 * 1000 });
    const acceso = new AccesoJugadoresPage(page);
    const nombreNuevo = `${ficha.nombre} editado`;

    await desvincular(userId);
    await page.context().clearCookies();

    try {
      await test.step('el canje vincula la ficha creada por el test', async () => {
      await page.goto(`/invitacion/${token}`);
      await acceso.entrar(cuenta.email, cuenta.password);
      await page.waitForURL((url) => url.pathname.startsWith('/unirme/'), { waitUntil: 'domcontentloaded' });
      await page.getByTestId('botonUnirmeGrupo').click();
      await page.waitForURL((url) => url.pathname.startsWith('/g/'), { waitUntil: 'domcontentloaded' });
      await esperarSesionAsentada(page);
      await page.goto('/mi-perfil');
      await expect(page.getByTestId('perfilNombre'), 'El perfil muestra el nombre de la ficha canjeada').toHaveValue(ficha.nombre);
        expect(await usada(tokenHash), 'El enlace queda usado').toBe(true);
      });

      await test.step('guarda otro nombre y otras posiciones', async () => {
        await page.getByTestId('perfilNombre').fill(nombreNuevo);
        await page.getByTestId('selectPosicionPrincipal').selectOption('delantero');
        await page.getByTestId('selectPosicionAlternativa').selectOption('mediocampista');
        await page.getByTestId('buttonGuardarPerfil').click();
        await expect(page.getByText('Perfil actualizado'), 'El perfil se guarda').toBeVisible();
        await expect(page.getByTestId('perfilNombre'), 'El nombre editado se queda').toHaveValue(nombreNuevo);
        await expect(page.getByTestId('selectPosicionPrincipal'), 'La posición principal se queda').toHaveValue('delantero');
        await expect(page.getByTestId('selectPosicionAlternativa'), 'La posición alternativa se queda').toHaveValue('mediocampista');
      });
    } finally {
      await desvincular(userId);
      await adminRest(`/rest/v1/jugadores?id=eq.${ficha.id}`, { method: 'DELETE' });
    }
  });
});

test('el admin genera un enlace genérico y otro de una ficha sin cuenta', async ({ page }) => {
  const admin = new AdministracionPage(page);

  await test.step('entra en administración', async () => {
    await admin.goto();
    await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
    await page.waitForURL('**/administracion', { waitUntil: 'domcontentloaded' });
    await admin.tabPlantilla.click();
  });

  await test.step('plantilla muestra el enlace del grupo y no el genérico antiguo', async () => {
    await expect(page.getByTestId('generarInvitacionGenerica'), 'Ya no se genera el enlace de un jugador nuevo').toHaveCount(0);
    await expect(page.getByTestId('bloqueInvitacionesGrupo'), 'El bloque del enlace del grupo está en plantilla').toBeVisible();
  });

  await test.step('una ficha sin cuenta recibe su propio enlace', async () => {
    const fichaSinCuenta = await crearFicha(`Sin cuenta ${Date.now()}`);
    const grupo = await adminRest('/rest/v1/grupos?select=id');
    const grupos = await grupo.json() as { id: number }[];
    for (const fila of grupos) {
      await adminRest('/rest/v1/grupo_miembros', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ grupo_id: fila.id, jugador_id: fichaSinCuenta.id, rol: 'jugador', activo: true }),
      });
    }
    await page.reload();
    await admin.tabPlantilla.click();
    const fila = page.getByTestId('filaJugadorAdmin').filter({ hasText: fichaSinCuenta.nombre }).first();
    await fila.getByTestId('generarInvitacionJugador').click();
    await expect(page.getByTestId('enlaceInvitacionPersonal'), 'El enlace personal usa /unirme').toHaveValue(/\/unirme\/.+/);
    await expect(fila.getByTestId('cuentaVinculada'), 'Generar el enlace no vincula la cuenta').toHaveCount(0);
  });
});

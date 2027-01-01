import { createHash, randomBytes } from 'crypto';
import { expect, test } from '@playwright/test';
import { adminRest } from './helpers/adminRest';
import { cuentaJugadorPrincipal, cuentaJugadorSinAdmin, cuentaJugadorSinFicha } from './helpers/cuentasJugador';
import { aplicarSesion } from './helpers/sesionNavegador';
import { fillControlado } from './helpers/fillControlado';
import { OnboardingPage } from './pageobjects/OnboardingPage';

function tokenNuevo() {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  return { token, tokenHash };
}

async function grupoPorSlug(slug: string) {
  const response = await adminRest(`/rest/v1/grupos?select=id,slug,nombre,dia_semana,hora_habitual&slug=eq.${slug}`);
  if (!response.ok) throw new Error(`No se pudo leer el grupo (${response.status})`);
  const filas = await response.json() as { id: number; slug: string; nombre: string; dia_semana: string | null; hora_habitual: string | null }[];
  return filas[0] ?? null;
}

test('sin sesión /unirme solo muestra la tarjeta mínima del grupo', async ({ page }) => {
  const grupo = await grupoPorSlug('ex-compis-uni');
  expect(grupo, 'Hay un grupo de prueba').toBeTruthy();
  const { token, tokenHash } = tokenNuevo();
  await adminRest(`/rest/v1/enlaces_unirse?grupo_id=eq.${grupo!.id}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  });
  const alta = await adminRest('/rest/v1/enlaces_unirse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ grupo_id: grupo!.id, token_hash: tokenHash }),
  });
  expect(alta.ok, 'Se guarda el enlace de unirse').toBeTruthy();

  try {
    const onboarding = new OnboardingPage(page);
    await test.step('la tarjeta enseña nombre y horario, sin plantilla', async () => {
      await page.goto(`/unirme/${token}`);
      await expect(onboarding.tituloUnirme, 'Aparece el nombre del grupo creado en la base').toHaveText(grupo!.nombre);
      await expect(onboarding.horarioUnirme, 'Hay un horario o un aviso').toBeVisible();
      await expect(page.getByTestId('botonRegistroUnirme'), 'Invita a crear cuenta').toBeVisible();
      await expect(page.getByTestId('botonLoginUnirme'), 'Invita a iniciar sesión').toBeVisible();
      await expect(page.getByTestId('listaMisGrupos'), 'No lista grupos internos').toHaveCount(0);
      await expect(page.getByTestId('linkPlantillaMenu'), 'No enseña la plantilla').toHaveCount(0);
      await expect(page.getByTestId('menuLateral'), 'Sin sesión no hay menú interno').toHaveCount(0);
    });

    await test.step('la API pública no filtra jugadores ni partidos', async () => {
      const vista = await page.request.get(`/api/unirme/${token}`);
      expect(vista.ok(), 'La vista mínima responde').toBeTruthy();
      const cuerpo = await vista.json() as Record<string, unknown>;
      expect(cuerpo.estado, 'El enlace es válido').toBe('valida');
      expect(cuerpo.nombre, 'Solo datos de la tarjeta').toBe(grupo!.nombre);
      expect(cuerpo, 'No incluye jugadores').not.toHaveProperty('jugadores');
      expect(cuerpo, 'No incluye partidos').not.toHaveProperty('partidos');
      const jugadores = await page.request.get('/api/jugadores');
      expect(jugadores.status(), 'Sin sesión la plantilla responde 401').toBe(401);
    });
  } finally {
    await adminRest(`/rest/v1/enlaces_unirse?token_hash=eq.${tokenHash}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
  }
});

async function limpiarAltaSinFicha() {
  const cuenta = cuentaJugadorSinFicha();
  const sesion = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email: cuenta.email, password: cuenta.password }),
  });
  if (!sesion.ok) return;
  const body = await sesion.json() as { access_token?: string };
  const parte = body.access_token?.split('.')[1];
  if (!parte) return;
  const payload = JSON.parse(Buffer.from(parte, 'base64url').toString('utf8')) as { sub?: string };
  if (!payload.sub) return;
  const ficha = await adminRest(`/rest/v1/jugadores?select=id&user_id=eq.${payload.sub}`);
  const filas = ficha.ok ? await ficha.json() as { id: number }[] : [];
  await adminRest(`/rest/v1/jugadores?user_id=eq.${payload.sub}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: null }),
  });
  for (const fila of filas) {
    await adminRest(`/rest/v1/grupo_miembros?jugador_id=eq.${fila.id}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
    await adminRest(`/rest/v1/jugadores?id=eq.${fila.id}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
  }
}

test('una cuenta de prueba sin ficha completa el perfil, crea un grupo y obtiene el enlace /unirme', async ({ page }) => {
  const sufijo = Date.now().toString(36);
  const nombreGrupo = `Grupo ${sufijo}`;
  const onboarding = new OnboardingPage(page);
  const cuenta = cuentaJugadorSinFicha();
  const acceso = page.getByTestId('accesoPruebaForm');

  await limpiarAltaSinFicha();

  await test.step('el registro abierto lleva al acceso y la cuenta de prueba pide el perfil', async () => {
    await onboarding.gotoRegistro();
    await expect(page, 'Sin formulario de alta se entra por el acceso').toHaveURL(/\/acceso-jugadores/);
    await expect(acceso, 'Las cuentas de prueba están disponibles').toBeVisible();
    await expect(acceso, 'El formulario de prueba espera a hidratar').toHaveAttribute('data-hydrated', 'true');
    await fillControlado(page.getByTestId('inputEmailPrueba'), cuenta.email);
    await fillControlado(page.getByTestId('inputPasswordPrueba'), cuenta.password);
    await page.getByTestId('buttonEntrarPrueba').click();
    await expect(onboarding.tituloCompletar, 'Pide completar el perfil').toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('completarPerfilForm'), 'El perfil espera a hidratar').toHaveAttribute('data-hydrated', 'true');
  });

  await test.step('completa el perfil y abre el asistente de crear grupo', async () => {
    await fillControlado(onboarding.completarNombre, `Jugador ${sufijo}`);
    await onboarding.botonGuardarFicha.click();
    await expect(onboarding.tituloCrearGrupo, 'El primer acceso abre el asistente').toBeVisible({ timeout: 20000 });
  });

  await test.step('el asistente crea el grupo y enseña el enlace', async () => {
    await onboarding.nombreGrupo.fill(nombreGrupo);
    await onboarding.pasoSiguiente.click();
    await expect(page.getByTestId('diaGrupo'), 'Pide el día habitual').toBeVisible();
    await onboarding.pasoSiguiente.click();
    await expect(page.getByTestId('pasoPuntosCrearGrupo'), 'Pide cómo se puntúa').toBeVisible();
    await expect(page.getByTestId('presetPuntos-futbolegas'), 'El preset Futbolegas viene marcado').toHaveAttribute('aria-pressed', 'true');
    await onboarding.pasoSiguiente.click();
    await expect(page.getByTestId('controlModoCamisetas'), 'Ofrece con o sin colores').toBeVisible();
    await expect(page.getByTestId('modoCamisetasConColores'), 'Con colores viene marcado').toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('parCamisetas-negro-blanco'), 'El par inicial es negro y blanco').toBeVisible();
    await expect(page.getByTestId('parCamisetas-blanco-naranja'), 'Ofrece un par de camisetas').toBeVisible();
    await onboarding.crearGrupo.click();
    await expect(page.getByTestId('tituloGrupoCreado'), 'Confirma el alta').toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('botonCompartirInvitacionGrupo'), 'El alta ofrece compartir el enlace').toBeVisible();
    await expect(page.getByTestId('notaEnlacePlantilla'), 'Indica dónde recuperar el enlace').toBeVisible();
    await expect(onboarding.enlaceInvitacion, 'El enlace usa /unirme').toHaveValue(/\/unirme\/[A-Za-z0-9_-]+/);
    const enlace = await onboarding.enlaceInvitacion.inputValue();
    await page.getByTestId('botonCopiarInvitacionGrupo').click();
    await expect(page.getByText('Enlace copiado'), 'Copiar enlace avisa que se copió').toBeVisible();
    const copiado = await page.evaluate(async () => {
      try {
        return await navigator.clipboard.readText();
      } catch {
        return null;
      }
    });
    if (copiado !== null) {
      expect(copiado, 'El enlace del grupo queda en el portapapeles').toBe(enlace);
    }
    await onboarding.irAlGrupo.click();
    await expect(page, 'Entra al grupo creado').toHaveURL(/\/g\//);
    const slug = new URL(page.url()).pathname.split('/')[2];
    await page.getByTestId('selectorGrupoMovil').click();
    await expect(page.getByTestId('hojaGrupos').getByTestId(`opcionGrupo-${slug}`), 'El grupo nuevo aparece en el selector sin recargar').toBeVisible();
    await page.getByTestId('hojaGrupos').getByTestId('linkMisGrupos').click();
    await expect(page.getByTestId(`misGrupos-${slug}`), 'El grupo nuevo aparece en Mis grupos sin recargar').toBeVisible();
    await expect(page.getByTestId(`misGrupos-${slug}`), 'La lista enseña el nombre creado en el test').toContainText(nombreGrupo);

    await test.step('el partido usa solo el nombre de la camiseta', async () => {
      await page.goto(`/g/${slug}`);
      const camisetas = await page.request.get('/api/camisetas');
      expect(camisetas.ok(), 'Lee las camisetas del grupo creado').toBeTruthy();
      const kits = (await camisetas.json() as { data?: { nombre: string; orden: number }[] }).data ?? [];
      expect(kits.length, 'El grupo nace con dos camisetas').toBeGreaterThanOrEqual(2);
      const creado = await page.request.post('/api/partidos', {
        data: { date: '2026-12-22T19:00:00' },
      });
      expect(creado.ok(), 'El admin del grupo nuevo puede crear un partido').toBeTruthy();
      const partidos = await page.request.get('/api/partidos?filter=last');
      expect(partidos.ok(), 'Lee el último partido del grupo').toBeTruthy();
      const ultimo = (await partidos.json() as { data?: { equipo1?: { nombre?: string }; equipo2?: { nombre?: string } }[] }).data?.[0];
      const nombresKit = kits.slice().sort((a, b) => a.orden - b.orden).map((kit) => kit.nombre);
      expect(ultimo?.equipo1?.nombre, 'El primer equipo usa el nombre de su camiseta').toBe(nombresKit[0]);
      expect(ultimo?.equipo2?.nombre, 'El segundo equipo usa el nombre de su camiseta').toBe(nombresKit[1]);
      expect(ultimo?.equipo1?.nombre ?? '', 'El nombre no lleva el slug del grupo').not.toContain(slug);
      expect(ultimo?.equipo2?.nombre ?? '', 'El nombre no lleva el slug del grupo').not.toContain(slug);
      await page.goto(`/g/${slug}`);
      const ultimoCard = page.getByTestId('ultimoPartidoDiv');
      await expect(ultimoCard, 'La portada enseña el último partido').toBeVisible({ timeout: 20000 });
      await expect(ultimoCard, 'La portada muestra el nombre de la primera camiseta').toContainText(nombresKit[0]);
      await expect(ultimoCard, 'La portada muestra el nombre de la segunda camiseta').toContainText(nombresKit[1]);
      await expect(ultimoCard, 'La portada no añade el slug al nombre del equipo').not.toContainText(slug);
    });

    const token = enlace.split('/unirme/')[1];
    await page.goto('about:blank');
    await page.context().clearCookies();
    await page.goto(`/unirme/${token}`);
    await expect(page.getByTestId('tituloUnirme'), 'El enlace abre la tarjeta del grupo creado').toHaveText(nombreGrupo);
    await limpiarAltaSinFicha();
  });
});

test('configuración del grupo es de admin y un jugador recibe 403', async ({ page }) => {
  await test.step('sin sesión la API de configuración responde 401', async () => {
    const response = await page.request.get('/api/grupos/configuracion');
    expect(response.status(), 'Sin sesión no hay configuración').toBe(401);
  });

  await test.step('un jugador del grupo no entra y la API responde 403', async () => {
    const jugador = cuentaJugadorSinAdmin();
    await aplicarSesion(page, jugador.email, jugador.password);
    const api = await page.request.get('/api/grupos/configuracion');
    expect(api.status(), 'Un jugador no lee la configuración').toBe(403);
    await page.goto('/g/ex-compis-uni/configuracion');
    await expect(page.getByTestId('paginaConfiguracion'), 'La pantalla de admin no se muestra').toHaveCount(0);
    await expect(page, 'El jugador vuelve a su perfil').toHaveURL(/\/mi-perfil/);
  });
});

test('el admin abre configuración y el sistema de puntos pide confirmación', async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  const onboarding = new OnboardingPage(page);
  await aplicarSesion(page, admin.email, admin.password);

  await test.step('el menú de administración enseña Configuración', async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/g/ex-compis-uni');
    await expect(onboarding.linkConfiguracion, 'El admin ve el enlace').toBeVisible({ timeout: 20000 });
    await onboarding.linkConfiguracion.click();
    await expect(onboarding.tituloConfig, 'Abre la configuración del grupo').toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('tituloConfigGeneral'), 'Hay sección general').toBeVisible();
    await expect(page.getByTestId('tituloConfigCamisetas'), 'Hay sección de camisetas').toBeVisible();
    await expect(page.getByTestId('tituloConfigPuntos'), 'Hay sección de puntos').toBeVisible();
    await expect(page.getByTestId('ejemploPuntos'), 'El ejemplo de puntos está visible').toBeVisible();
    await expect(page.getByTestId('tituloConfigTemporadas'), 'Hay sección de temporadas').toBeVisible();
  });

  await test.step('cambiar puntos pide confirmación inline antes de recalcular', async () => {
    await page.getByTestId('presetPuntos-personalizado').click();
    const victoria = page.getByTestId('puntosVictoria');
    await expect(victoria, 'Personalizado enseña los tres valores').toBeVisible();
    const actual = Number(await victoria.inputValue());
    const siguiente = actual === 3 ? 4 : 3;
    await victoria.fill(String(siguiente));
    await page.getByTestId('guardarPuntos').click();
    await expect(page.getByTestId('confirmarRecalculoPuntos'), 'Pide confirmar el recálculo').toBeVisible();
    await page.getByTestId('puntosVictoria').fill(String(actual));
  });
});

test('un jugador con sesión se une por /unirme y un código pega el mismo enlace', async ({ page }) => {
  const grupo = await grupoPorSlug('compis-trabajo');
  expect(grupo, 'Hay un segundo grupo de prueba').toBeTruthy();
  const { token, tokenHash } = tokenNuevo();
  await adminRest(`/rest/v1/enlaces_unirse?grupo_id=eq.${grupo!.id}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  });
  const alta = await adminRest('/rest/v1/enlaces_unirse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ grupo_id: grupo!.id, token_hash: tokenHash }),
  });
  expect(alta.ok, 'Se guarda el enlace de unirse').toBeTruthy();

  const jugador = { email: 'jugador5@futbolegas.com', password: 'password123' };
  const membresiaAntes = await adminRest(
    `/rest/v1/grupo_miembros?select=jugador_id,activo&grupo_id=eq.${grupo!.id}&jugador_id=eq.5`,
  );
  const filasAntes = await membresiaAntes.json() as { jugador_id: number; activo: boolean }[];

  try {
    await test.step('con sesión el enlace une y entra al grupo', async () => {
      await aplicarSesion(page, jugador.email, jugador.password);
      await page.goto(`/unirme/${token}`);
      await expect(page.getByTestId('botonUnirmeGrupo'), 'Con sesión pide confirmar la unión').toBeVisible();
      await page.getByTestId('botonUnirmeGrupo').click();
      await expect(page, 'Tras unirse entra al grupo').toHaveURL(new RegExp(`/g/${grupo!.slug}`), { timeout: 20000 });
      await page.getByTestId('selectorGrupoMovil').click();
      await expect(page.getByTestId('hojaGrupos').getByTestId(`opcionGrupo-${grupo!.slug}`), 'El grupo unido aparece en el selector sin recargar').toBeVisible();
    });

    await test.step('mis grupos acepta el enlace pegado', async () => {
      await page.goto('/mis-grupos');
      await expect(page.getByTestId('botonTengoCodigo'), 'Puede pegar un código').toBeVisible();
      await page.getByTestId('botonTengoCodigo').click();
      await page.getByTestId('inputCodigoGrupo').fill(`/unirme/${token}`);
      await page.getByTestId('botonUnirmeCodigo').click();
      await expect(page, 'El código abre la tarjeta o el grupo').toHaveURL(/\/(unirme|g)\//, { timeout: 20000 });
    });
  } finally {
    await adminRest(`/rest/v1/enlaces_unirse?token_hash=eq.${tokenHash}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
    if (filasAntes.length === 0) {
      await adminRest(`/rest/v1/grupo_miembros?grupo_id=eq.${grupo!.id}&jugador_id=eq.5`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      });
    }
  }
});

test('sin colores deja las camisetas en negro y blanco', async ({ page }) => {
  const sufijo = Date.now().toString(36);
  const nombreGrupo = `SinColor ${sufijo}`;
  const onboarding = new OnboardingPage(page);
  const cuenta = cuentaJugadorSinFicha();

  await limpiarAltaSinFicha();

  await test.step('llega al paso de camisetas', async () => {
    await page.goto('/acceso-jugadores');
    await expect(page.getByTestId('accesoPruebaForm'), 'El formulario de prueba espera a hidratar').toHaveAttribute('data-hydrated', 'true');
    await fillControlado(page.getByTestId('inputEmailPrueba'), cuenta.email);
    await fillControlado(page.getByTestId('inputPasswordPrueba'), cuenta.password);
    await page.getByTestId('buttonEntrarPrueba').click();
    await expect(onboarding.tituloCompletar, 'Pide completar el perfil').toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('completarPerfilForm'), 'El perfil espera a hidratar').toHaveAttribute('data-hydrated', 'true');
    await fillControlado(onboarding.completarNombre, `Jugador ${sufijo}`);
    await onboarding.botonGuardarFicha.click();
    await expect(onboarding.tituloCrearGrupo, 'Abre el asistente').toBeVisible({ timeout: 20000 });
    await onboarding.nombreGrupo.fill(nombreGrupo);
    await onboarding.pasoSiguiente.click();
    await onboarding.pasoSiguiente.click();
    await expect(page.getByTestId('pasoPuntosCrearGrupo'), 'El paso 3 pide cómo se puntúa').toBeVisible();
    await onboarding.pasoSiguiente.click();
    await expect(page.getByTestId('controlModoCamisetas'), 'El paso 4 ofrece el modo de colores').toBeVisible();
  });

  await test.step('sin colores oculta pares y paleta y deja negro y blanco', async () => {
    await page.getByTestId('parCamisetas-azul-rojo').click();
    await page.getByTestId('modoCamisetasSinColores').click();
    await expect(page.getByTestId('modoCamisetasSinColores'), 'Sin colores queda marcado').toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('parCamisetas-negro-blanco'), 'Los pares se ocultan').toHaveCount(0);
    await expect(page.getByTestId('paletaCamisetasAlta'), 'La paleta se oculta').toHaveCount(0);
    await expect(page.getByTestId('notaSinColores'), 'Aclara que se usan negro y blanco').toBeVisible();
    const colores = page.getByTestId('camisetasSinColores').getByTestId('camiseta-equipo');
    await expect(colores, 'Hay dos camisetas').toHaveCount(2);
    await expect(colores.nth(0), 'La primera es negra').toHaveAttribute('data-color', '#18181b');
    await expect(colores.nth(1), 'La segunda es blanca').toHaveAttribute('data-color', '#ffffff');
    await expect(colores.nth(0), 'La negra lleva borde claro').toHaveAttribute('data-borde', '#D4D4D8');
  });

  await test.step('el grupo se guarda con negro y blanco', async () => {
    await onboarding.crearGrupo.click();
    await expect(page.getByTestId('tituloGrupoCreado'), 'Confirma el alta').toBeVisible({ timeout: 20000 });
    await onboarding.irAlGrupo.click();
    await expect(page, 'Entra al grupo creado').toHaveURL(/\/g\//);
    const camisetas = await page.request.get('/api/camisetas');
    expect(camisetas.ok(), 'Lee las camisetas del grupo creado').toBeTruthy();
    const payload = await camisetas.json() as { data?: { color: string }[] };
    const colores = (payload.data ?? []).map((fila) => fila.color.toUpperCase()).sort();
    expect(colores, 'Guarda negro y blanco').toEqual(['#18181B', '#FFFFFF']);
    await limpiarAltaSinFicha();
  });
});

import { expect, test, type Page } from '@playwright/test';
import { irA } from './helpers/irA';
import { esperarSesionAsentada } from './helpers/esperarSesionAsentada';
import { fillControlado } from './helpers/fillControlado';
import { cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import { AccesoJugadoresPage, HeaderPage, PerfilPage } from './pageobjects';
import { adminRest } from './helpers/adminRest';

const cuenta = cuentaJugadorSinAdmin();

type JugadorPrueba = {
  id: number;
  nombre: string;
  dorsal: number;
  nivel: string | null;
};

async function jugadoresVinculados(): Promise<JugadorPrueba[]> {
  const response = await adminRest(
    '/rest/v1/jugadores?select=id,nombre,dorsal,nivel&user_id=not.is.null&order=id.asc&limit=3'
  );
  if (!response.ok) {
    throw new Error(`No se pudieron leer los jugadores de prueba (${response.status})`);
  }
  const rows = await response.json();
  if (!rows[0] || !rows[1] || !rows[2]) {
    throw new Error('Faltan los jugadores de prueba vinculados');
  }
  return rows;
}

async function resetJugador(id: number, perfil: Record<string, string | null>) {
  const profileResponse = await adminRest(`/rest/v1/jugadores?id=eq.${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(perfil),
  });
  if (!profileResponse.ok) {
    throw new Error(`No se pudo restaurar el perfil (${profileResponse.status}) ${await profileResponse.text()}`);
  }
}

async function accessTokenFromPage(page: Page) {
  const cookies = await page.context().cookies();
  const parts = cookies
    .filter((cookie) => cookie.name.includes('-auth-token'))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (parts.length === 0) return null;
  const raw = parts.map((cookie) => cookie.value).join('');
  const encoded = raw.startsWith('base64-') ? raw.slice('base64-'.length) : raw;
  const json = Buffer.from(encoded, 'base64url').toString('utf8');
  const parsed = JSON.parse(json);
  return (parsed.access_token ?? null) as string | null;
}

test.describe.serial('Acceso jugadores', () => {
  let propio: JugadorPrueba;
  let ajeno: JugadorPrueba;

  test.beforeAll(async () => {
    const vinculados = await jugadoresVinculados();
    propio = vinculados[2];
    ajeno = vinculados[1];
    await resetJugador(propio.id, {
      nombre: propio.nombre,
      posicion_principal: 'defensa',
      posicion_alternativa: null,
      nivel: 'federado',
    });
    await resetJugador(ajeno.id, {
      nombre: ajeno.nombre,
      posicion_principal: 'delantero',
      posicion_alternativa: 'mediocampista',
      nivel: 'paquete',
    });
  });

  test.afterAll(async () => {
    if (!propio || !ajeno) return;
    await resetJugador(propio.id, {
      nombre: propio.nombre,
      posicion_principal: 'defensa',
      posicion_alternativa: null,
      nivel: 'federado',
    });
    await resetJugador(ajeno.id, {
      nombre: ajeno.nombre,
      posicion_principal: 'delantero',
      posicion_alternativa: 'mediocampista',
      nivel: 'paquete',
    });
  });

  test('la cuenta no sale en lecturas públicas y el anon key no escribe', async ({ request }) => {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

    await test.step('el detalle público y la clasificación no incluyen la cuenta', async () => {
      const detalle = await request.get(`/api/jugadores/${propio.id}`);
      const detalleText = await detalle.text();
      expect(detalle.ok(), 'El detalle público debe responder').toBeTruthy();
      expect(detalleText, 'El detalle no incluye user_id').not.toContain('user_id');

      const lista = await request.get('/api/jugadores');
      expect(lista.ok(), 'La lista pública debe responder').toBeTruthy();
      expect(await lista.text(), 'La lista no incluye user_id').not.toContain('user_id');

      const clasificacion = await request.get('/api/clasificacion');
      expect(await clasificacion.text(), 'La clasificación no incluye user_id').not.toContain('user_id');
    });

    await test.step('el anon key no puede leer user_id ni borrar partidos', async () => {
      const leaked = await fetch(`${supabaseUrl}/rest/v1/jugadores?select=user_id`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      });
      expect(leaked.ok, 'Seleccionar user_id con el anon key debe fallar').toBeFalsy();

      const sample = await fetch(`${supabaseUrl}/rest/v1/partidos?select=id&limit=1`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      });
      const [{ id }] = await sample.json();
      await fetch(`${supabaseUrl}/rest/v1/partidos?id=eq.${id}`, {
        method: 'DELETE',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          Prefer: 'return=representation',
        },
      });
      const still = await fetch(`${supabaseUrl}/rest/v1/partidos?select=id&id=eq.${id}`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      });
      const rows = await still.json();
      expect(rows, 'Un DELETE anónimo no puede borrar el partido').toEqual([{ id }]);
    });
  });

  test('un jugador entra con la cuenta de prueba, edita su perfil y no administra', async ({ page, request }) => {
    const acceso = new AccesoJugadoresPage(page);
    const perfil = new PerfilPage(page);
    const nombreNuevo = `${propio.nombre} editado`;

    await test.step('el acceso muestra Google y no pide teléfono', async () => {
      await acceso.goto();
      await expect(acceso.botonGoogle, 'El botón de Google está visible').toBeVisible();
      await expect(page.getByTestId('inputTelefonoJugador'), 'No hay campo de teléfono').toHaveCount(0);
      await expect(page.getByText(/sms|otp|código/i), 'No queda rastro de SMS').toHaveCount(0);
    });

    await test.step('la cuenta de prueba deja al jugador en su perfil', async () => {
      await acceso.entrar(cuenta.email, cuenta.password);
      await page.waitForURL((url) => url.pathname !== '/acceso-jugadores');
      await expect(page, 'El jugador no acaba en administración').not.toHaveURL(/\/administracion/);
      await esperarSesionAsentada(page);
      if (new URL(page.url()).pathname !== '/mi-perfil') {
        await irA(page, '/mi-perfil');
      }
      await perfil.isReady();
      await expect(perfil.nombre, 'El nombre visible es el del jugador vinculado').toHaveValue(propio.nombre);
      await expect(perfil.dorsal, 'El dorsal se muestra y no es un campo editable').toHaveText(String(propio.dorsal));
    });

    await test.step('el menú del avatar muestra el perfil y el cierre de sesión, no Administración', async () => {
      await expect(page.getByTestId('cuentaHeader'), 'La cuenta del header está hidratada').toHaveAttribute('data-hydrated', 'true');
      await expect(page.getByTestId('menuButton'), 'No hay pestaña Más').toHaveCount(0);
      await new HeaderPage(page).abrirMenu();
      await expect(page.getByTestId('menuReglas'), 'Reglas ya no está en el menú').toHaveCount(0);
      await expect(page.getByTestId('menuMiPerfil'), 'El jugador ve Mi perfil').toBeVisible();
      await expect(page.getByTestId('menuCerrarSesion'), 'El cierre de sesión está en el menú del avatar').toBeVisible();
      await expect(page.getByTestId('menuAdministracion'), 'El jugador no ve Administración').toHaveCount(0);
      await page.keyboard.press('Escape');
    });

    await test.step('guarda la posición y el nivel ya asignado queda solo lectura', async () => {
      await perfil.selectPosicionPrincipal.selectOption('delantero');
      await perfil.selectPosicionAlternativa.selectOption('mediocampista');
      await expect(perfil.selectNivel, 'Con nivel asignado no hay selector').toHaveCount(0);
      await expect(perfil.nivelSoloLectura, 'El nivel asignado se muestra como badge').toBeVisible();
      await expect(perfil.notaNivel, 'La nota dice quién ajusta el nivel').toHaveText('El nivel lo ajusta el administrador.');
      await perfil.buttonGuardar.click();
      await expect(page.getByText('Perfil actualizado'), 'Debe confirmar el guardado').toBeVisible();
      await page.reload();
      await perfil.isReady();
      await expect(perfil.selectPosicionPrincipal, 'La posición principal se conserva').toHaveValue('delantero');
      await expect(perfil.selectPosicionAlternativa, 'La posición alternativa se conserva').toHaveValue('mediocampista');
      await expect(perfil.nivelSoloLectura, 'El nivel sigue en solo lectura').toBeVisible();

      const cambioNivel = await page.request.patch('/api/perfil', {
        data: {
          posicion_principal: 'delantero',
          posicion_alternativa: 'mediocampista',
          nivel: 'leyenda',
        },
      });
      expect(cambioNivel.status(), 'No se puede cambiar un nivel ya asignado').toBe(403);

      const detalle = await page.request.get(`/api/jugadores/${propio.id}`);
      const text = await detalle.text();
      expect(text, 'El detalle público sigue sin user_id').not.toContain('user_id');
      expect(text, 'Con sesión, el detalle incluye el nivel que fijó el test').toContain('federado');
    });

    await test.step('puede cambiar su nombre, no el dorsal ni la ficha de otro jugador', async () => {
      await fillControlado(perfil.nombre, nombreNuevo);
      await perfil.buttonGuardar.click();
      await expect(page.getByText('Perfil actualizado'), 'El nombre editado se guarda').toBeVisible();
      await expect(perfil.nombre, 'El nombre nuevo queda en el perfil').toHaveValue(nombreNuevo);

      const dorsal = await page.request.patch('/api/perfil', { data: { dorsal: 99 } });
      expect(dorsal.status(), 'El perfil rechaza el dorsal').toBe(400);
      await expect(perfil.dorsal, 'El dorsal no cambia').toHaveText(String(propio.dorsal));

      const ajenoPatch = await page.request.patch(`/api/jugadores/${ajeno.id}`, {
        data: { nombre: 'Tomado', dorsal: ajeno.dorsal, posicion_principal: 'defensa', nivel: 'paquete' },
      });
      expect(ajenoPatch.status(), 'Editar otro jugador por la API de admin responde 403').toBe(403);

      const fecha = (() => {
        const dia = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
        const pad = (valor: number) => String(valor).padStart(2, '0');
        return `${dia.getFullYear()}-${pad(dia.getMonth() + 1)}-${pad(dia.getDate())}T18:00:00`;
      })();
      const anonPartido = await request.post('/api/partidos', { data: { date: fecha } });
      expect(anonPartido.status(), 'Sin sesión, crear un partido responde 401').toBe(401);
      const partido = await page.request.post('/api/partidos', { data: { date: fecha } });
      expect(partido.status(), 'Un jugador no puede crear partidos').toBe(403);
      const resultado = await page.request.post('/api/partidos/1', { data: { equipo1_goles: 1, equipo2_goles: 0 } });
      expect([401, 403], 'Un jugador no puede guardar un resultado').toContain(resultado.status());
      const alineacion = await page.request.post(`/api/partidos/1/alineaciones/${propio.id}`);
      expect(alineacion.status(), 'Un jugador no puede convocar').toBe(403);

      const token = await accessTokenFromPage(page);
      expect(token, 'La sesión del jugador tiene access token').toBeTruthy();
      const rest = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/jugadores?id=eq.${ajeno.id}`, {
        method: 'PATCH',
        headers: {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({ nivel: 'leyenda', nombre: 'Tomado' }),
      });
      const updated = await rest.json();
      expect(Array.isArray(updated) ? updated : [], 'RLS no deja actualizar la fila de otro jugador').toHaveLength(0);
      const ajenoActual = (await jugadoresVinculados())[1];
      expect(ajenoActual.nivel, 'El nivel del otro jugador no cambia').toBe('paquete');
      expect(ajenoActual.nombre, 'El nombre del otro jugador no cambia').toBe(ajeno.nombre);

      const propioRest = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/jugadores?id=eq.${propio.id}`, {
        method: 'PATCH',
        headers: {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({ nombre: 'Hackeado', dorsal: 99 }),
      });
      expect(propioRest.ok, 'El jugador no puede cambiar su dorsal por REST').toBeFalsy();
      await expect(perfil.dorsal, 'El dorsal sigue igual').toHaveText(String(propio.dorsal));
    });

    await test.step('la administración redirige al jugador y la misma cuenta vuelve a entrar', async () => {
      await irA(page, '/administracion');
      await expect(page, 'Administración devuelve al jugador a su perfil').toHaveURL(/\/mi-perfil$/);
      await expect(perfil.nombre, 'Vuelve a su perfil').toBeVisible();
      await expect(page.getByTestId('nuevoJugadorNombre'), 'No ve el alta de jugadores').toHaveCount(0);

      await irA(page, '/armarEquipos/1');
      await expect(page, 'Armar equipos devuelve al jugador a su perfil').toHaveURL(/\/mi-perfil$/);
      await expect(perfil.nombre, 'Armar equipos también vuelve al perfil').toBeVisible();

      await expect(page.getByTestId('cuentaHeader'), 'La cuenta del header está hidratada').toHaveAttribute('data-hydrated', 'true');
      const header = new HeaderPage(page);
      await header.abrirMenu();
      await header.menuCerrarSesion.click();
      await expect(page.getByTestId('confirmacionCerrarSesion'), 'Cerrar sesión pide confirmación').toBeVisible();
      await page.getByTestId('buttonConfirmarCerrarSesion').click();
      await expect(page.getByTestId('linkEntrar'), 'Al cerrar sesión vuelve Entrar').toBeVisible();
      await page.waitForURL((url) => url.pathname === '/' || url.pathname === '/acceso-jugadores');

      await acceso.goto();
      await acceso.entrar(cuenta.email, cuenta.password);
      await page.waitForURL((url) => url.pathname !== '/acceso-jugadores');
      await esperarSesionAsentada(page);
      if (new URL(page.url()).pathname !== '/mi-perfil') {
        await irA(page, '/mi-perfil');
      }
      await perfil.isReady();
      await expect(perfil.nombre, 'Sigue entrando como el mismo jugador').toHaveValue(nombreNuevo);
    });
  });
});

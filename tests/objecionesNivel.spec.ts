import { expect, test, type Page } from '@playwright/test';
import { adminRest } from './helpers/adminRest';
import { cuentaJugadorSecundario, cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import { borrarFila } from './helpers/partidoDePrueba';
import { aplicarSesion } from './helpers/sesionNavegador';
import { peticionApp } from './helpers/peticionApp';
import { peticionUnaVez } from './helpers/peticionUnaVez';
import { AdministracionPage, JugadorDetallePage } from './pageobjects';

const jugador = cuentaJugadorSinAdmin();
const jugador2 = cuentaJugadorSecundario();

function dorsalDePrueba() {
  return 10000 + Math.floor(Math.random() * 80000);
}

async function crearJugador(nombre: string, nivel: string | null) {
  const creado = await adminRest('/rest/v1/jugadores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      nombre,
      dorsal: dorsalDePrueba(),
      posicion_principal: 'defensa',
      posicion_alternativa: 'mediocampista',
      nivel: nivel ?? 'paquete',
    }),
  });
  const texto = await creado.text();
  if (!creado.ok) throw new Error(`No se pudo crear el jugador de prueba (${creado.status} ${texto.slice(0, 180)})`);
  const filas = JSON.parse(texto) as { id: number }[];
  const id = filas[0]?.id;
  if (!id) throw new Error('El alta de prueba no devolvió id');
  if (nivel === null) {
    const limpio = await adminRest(`/rest/v1/jugadores?id=eq.${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ nivel: null }),
    });
    if (!limpio.ok) throw new Error(`No se pudo dejar el nivel vacío (${limpio.status})`);
  }
  const gruposRes = await adminRest('/rest/v1/grupos?select=id&slug=eq.ex-compis-uni');
  const grupos = await gruposRes.json() as { id: number }[];
  const miembro = await adminRest('/rest/v1/grupo_miembros', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({
      grupo_id: grupos[0].id,
      jugador_id: id,
      rol: 'jugador',
      activo: true,
      nivel: nivel ?? null,
    }),
  });
  if (!miembro.ok) throw new Error(`No se pudo meter la ficha en el grupo (${miembro.status})`);
  return id;
}

async function objecionesDe(jugadorId: number) {
  const respuesta = await adminRest(
    `/rest/v1/objeciones_nivel?jugador_objetado_id=eq.${jugadorId}&select=id,estado,omite_cooldown,resolved_at,resolved_by,nivel_actual,nivel_sugerido,jugador_objetor_id`,
  );
  if (!respuesta.ok) throw new Error(`No se pudieron leer las objeciones (${respuesta.status})`);
  return respuesta.json() as Promise<Array<{
    id: number;
    estado: string;
    omite_cooldown: boolean;
    resolved_at: string | null;
    resolved_by: string | null;
    nivel_actual: string;
    nivel_sugerido: string;
    jugador_objetor_id: number;
  }>>;
}

async function entrarAdmin(page: Page) {
  await page.context().clearCookies();
  const admin = new AdministracionPage(page);
  await admin.goto();
  await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
  await page.waitForURL('**/administracion');
  await expect(page.getByTestId('tituloAdministracion'), 'Administración termina de cargar').toBeVisible();
  return admin;
}

function tarjetaDe(page: Page, nombre: string) {
  return page.getByTestId('tarjeta-objecion').filter({ hasText: nombre });
}

test.describe('Objeciones de nivel', () => {
  test('la ficha permite objetar y la API aplica las restricciones', async ({ page, browser }) => {
    test.setTimeout(120000);
    const marca = Date.now();
    const nombre = `Obj ${marca}`;
    const sinNivelNombre = `Sin nivel ${marca}`;
    let id: number | null = null;
    let sinNivelId: number | null = null;
    const visitante = await browser.newContext();
    const otro = await browser.newContext();

    try {
      id = await crearJugador(nombre, 'paquete');
      sinNivelId = await crearJugador(sinNivelNombre, null);

      await test.step('el listado no lleva nivel y la ficha pública sí, sin botón', async () => {
        const pagina = await visitante.newPage();
        const lista = await peticionApp(pagina, 'GET', '/api/jugadores');
        expect(lista.ok, 'El listado público responde').toBeTruthy();
        const cuerpo = await lista.json() as { data: Array<Record<string, unknown>> };
        const fila = cuerpo.data.find((jugadorFila) => jugadorFila.nombre === nombre);
        expect(fila, 'La ficha creada está en el listado').toBeTruthy();
        expect('nivel' in (fila ?? {}), 'El listado no incluye nivel').toBe(false);

        await pagina.goto('/jugadores', { waitUntil: 'domcontentloaded' });
        const row = pagina.getByTestId('jugadores-row').filter({ hasText: nombre });
        await expect(row, 'La fila del jugador creado aparece en la plantilla').toBeVisible();
        await row.scrollIntoViewIfNeeded();
        await expect(row.getByTestId('jugador-nivel'), 'La fila no pinta el nivel').toHaveCount(0);
        await row.getByTestId('jugadores-enlace').click();
        await pagina.waitForURL(new RegExp(`/jugadorDetalle/${id}$`));

        const detalle = new JugadorDetallePage(pagina);
        await detalle.isReady();
        await expect(detalle.nombre, 'La cabecera muestra el nombre creado por el test').toHaveText(nombre);
        await expect(detalle.ficha, 'Hay tarjeta de ficha').toBeVisible();
        await expect(detalle.posicion, 'La posición es la que fijó el alta').toContainText('Defensa');
        await expect(detalle.posicion, 'La alternativa es la que fijó el alta').toContainText('Mediocampista');
        await expect(detalle.nivel, 'Sin sesión no hay fila de nivel').toHaveCount(0);
        await expect(pagina.getByTestId('jugador-nivel-badge'), 'Sin sesión no hay badge de nivel').toHaveCount(0);
        await expect(detalle.botonObjetar, 'Un visitante no ve Objetar').toHaveCount(0);
        await expect(pagina.getByTestId('enlace-editar-perfil'), 'Un visitante no edita el perfil').toHaveCount(0);

        const detalleApi = await peticionApp(pagina, 'GET', `/api/jugadores/${id}`);
        expect(detalleApi.ok, 'El detalle responde sin sesión').toBeTruthy();
        const fichaPublica = ((await detalleApi.json()) as { data?: Array<Record<string, unknown>> }).data?.[0] ?? {};
        expect('nivel' in fichaPublica, 'Sin sesión la API no incluye nivel').toBe(false);

        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
        const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
        const columna = await peticionUnaVez(`${supabaseUrl}/rest/v1/jugadores?select=nivel&id=eq.${id}`, {
          headers: { apikey: anon, Authorization: `Bearer ${anon}` },
        });
        expect(columna.ok, 'anon no puede leer la columna nivel').toBeFalsy();
        const resto = await peticionUnaVez(`${supabaseUrl}/rest/v1/jugadores?select=id,nombre&id=eq.${id}`, {
          headers: { apikey: anon, Authorization: `Bearer ${anon}` },
        });
        expect(resto.ok, 'anon sigue leyendo el nombre').toBeTruthy();
        const filasAnon = await resto.json() as Array<Record<string, unknown>>;
        expect('nivel' in (filasAnon[0] ?? {}), 'La fila anónima no trae nivel').toBe(false);

        const anonimo = await peticionApp(pagina, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'federado' });
        expect(anonimo.status, 'Sin sesión, objetar responde 401').toBe(401);
      });

      await test.step('el propio jugador edita su perfil y no se objeta', async () => {
        await aplicarSesion(page, jugador.email, jugador.password);
        const perfil = await peticionApp(page, 'GET', '/api/perfil');
        expect(perfil.ok, 'El perfil del jugador de prueba responde').toBeTruthy();
        const mio = await perfil.json() as { data: { id: number } };
        await page.goto(`/jugadorDetalle/${mio.data.id}`);
        await expect(page.getByTestId('jugador-nombre'), 'La ficha propia termina de cargar').toBeVisible();
        await expect(page.getByTestId('enlace-editar-perfil'), 'Ve el enlace a su perfil').toBeVisible();
        await expect(page.getByTestId('boton-objetar'), 'No puede objetarse').toHaveCount(0);
        const propio = await peticionApp(page, 'POST', `/api/jugadores/${mio.data.id}/objeciones`, { nivel_sugerido: 'leyenda' });
        expect(propio.status, 'Objetar el propio perfil responde 403').toBe(403);
        expect((await propio.json()).code, 'El código es propio').toBe('propio');
      });

      await test.step('objeta a otro jugador y la objeción queda pendiente', async () => {
        const detalle = new JugadorDetallePage(page);
        await detalle.goto(id!);
        await detalle.isReady();
        await expect(detalle.nivel, 'Con sesión se ve la fila de nivel').toBeVisible();
        await expect(page.getByTestId('jugador-nivel-badge'), 'El badge es el nivel que creó el test').toHaveText('Paquete');
        await expect(detalle.botonObjetar, 'Ve Objetar').toBeVisible();
        await detalle.botonObjetar.click();
        await expect(page.getByTestId('objecion-niveles'), 'Los niveles son un radiogroup').toHaveAttribute('role', 'radiogroup');
        await expect(page.getByTestId('objecion-titulo'), 'El título nombra al jugador creado').toContainText(nombre);
        await expect(page.getByTestId('objecion-nivel-actual'), 'El subtítulo muestra el nivel creado').toContainText('Paquete');
        await expect(page.getByTestId('objecion-nivel-paquete'), 'No se ofrece el nivel actual').toHaveCount(0);
        await expect(page.getByTestId('objecion-enviar'), 'Enviar espera a elegir nivel').toBeDisabled();
        await page.getByTestId('objecion-nivel-federado').click();
        const motivo = 'Motivo de la prueba';
        await page.getByTestId('objecion-motivo').fill(motivo);
        await expect(page.getByTestId('objecion-motivo-contador'), 'El contador sigue al texto').toHaveText(`${motivo.length}/200`);
        await expect(page.getByText('La verá el administrador para revisarla.'), 'Hay nota de transparencia').toBeVisible();
        await page.getByTestId('objecion-enviar').click();
        await expect(page.getByText('Objeción enviada. El admin la revisará.'), 'Confirma el envío').toBeVisible();
        await expect(page.getByTestId('objecion-pendiente'), 'El botón pasa a pendiente').toBeVisible();
        await expect(detalle.botonObjetar, 'Ya no se puede volver a abrir').toHaveCount(0);
      });

      await test.step('duplicada, sin nivel, motivo largo y privacidad', async () => {
        const duplicada = await peticionApp(page, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'leyenda' });
        expect(duplicada.status, 'La segunda pendiente es 409').toBe(409);
        expect((await duplicada.json()).code, 'El código es duplicada').toBe('duplicada');

        const larga = await peticionApp(page, 'POST', `/api/jugadores/${sinNivelId}/objeciones`, { nivel_sugerido: 'federado', motivo: 'x'.repeat(201) });
        expect(larga.status, 'Sin nivel no se puede objetar').toBe(400);
        expect((await larga.json()).code, 'El código es sin nivel').toBe('sin_nivel');

        await page.goto(`/jugadorDetalle/${sinNivelId}`);
        await expect(page.getByTestId('jugador-nivel-badge'), 'Sin nivel se muestra como Sin indicar').toHaveText('Sin indicar');
        await expect(page.getByTestId('boton-objetar'), 'Sin nivel no se puede objetar').toHaveCount(0);

        const paginaOtro = await otro.newPage();
        await aplicarSesion(paginaOtro, jugador2.email, jugador2.password);
        const ajena = await peticionApp(paginaOtro, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'leyenda', motivo: 'Otro motivo de prueba' });
        expect(ajena.status, 'Otro jugador puede objetar al mismo').toBe(201);

        const estado = await peticionApp(page, 'GET', `/api/jugadores/${id}/objeciones`);
        const estadoJson = await estado.json() as { accion?: string };
        expect(estadoJson, 'El estado propio no incluye objeciones ajenas').toEqual({ accion: 'pendiente' });

        const mio = await peticionApp(page, 'GET', '/api/perfil');
        const miId = (await mio.json()).data.id as number;
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
        const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
        const tokenRes = await peticionUnaVez(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: { apikey: anon, 'Content-Type': 'application/json' },
          body: JSON.stringify(jugador),
        });
        const token = (await tokenRes.json()).access_token as string;
        const rest = await peticionUnaVez(
          `${supabaseUrl}/rest/v1/objeciones_nivel?jugador_objetado_id=eq.${id}&select=jugador_objetor_id,motivo`,
          { headers: { apikey: anon, Authorization: `Bearer ${token}` } },
        );
        expect(rest.ok, 'El jugador puede leer solo por RLS').toBeTruthy();
        const vistas = await rest.json() as { jugador_objetor_id: number; motivo: string | null }[];
        expect(vistas.length, 'Solo ve su fila').toBeGreaterThan(0);
        expect(vistas.every((fila) => fila.jugador_objetor_id === miId), 'No ve la objeción del otro').toBe(true);
        expect(vistas.some((fila) => fila.motivo === 'Otro motivo de prueba'), 'No aparece el motivo ajeno').toBe(false);

        const anonRest = await peticionUnaVez(`${supabaseUrl}/rest/v1/objeciones_nivel?select=id`, {
          headers: { apikey: anon, Authorization: `Bearer ${anon}` },
        });
        expect(anonRest.ok, 'El anon key no lee objeciones').toBeFalsy();

        const insertDirecto = await peticionUnaVez(`${supabaseUrl}/rest/v1/objeciones_nivel`, {
          method: 'POST',
          headers: {
            apikey: anon,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            jugador_objetado_id: id,
            jugador_objetor_id: miId,
            nivel_actual: 'leyenda',
            nivel_sugerido: 'federado',
            estado: 'aceptada',
            omite_cooldown: true,
          }),
        });
        expect(insertDirecto.ok, 'El JWT no inserta objeciones por PostgREST').toBeFalsy();
      });

      await test.step('el admin no objeta', async () => {
        await aplicarSesion(page, process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
        await page.goto(`/jugadorDetalle/${id}`);
        await expect(page.getByTestId('jugador-nombre'), 'La ficha carga con sesión de admin').toBeVisible();
        await expect(page.getByTestId('boton-objetar'), 'El admin no ve Objetar').toHaveCount(0);
        const respuesta = await peticionApp(page, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'leyenda' });
        expect(respuesta.status, 'El admin recibe 403').toBe(403);
        expect((await respuesta.json()).code, 'El código es admin').toBe('admin');
      });
    } finally {
      await visitante.close();
      await otro.close();
      if (id != null) await borrarFila('jugadores', id);
      if (sinNivelId != null) await borrarFila('jugadores', sinNivelId);
    }
  });

  test('el admin acepta desde Administración y cierra el resto', async ({ page, browser }) => {
    test.setTimeout(120000);
    const nombre = `Acepta ${Date.now()}`;
    let id: number | null = null;
    const segundo = await browser.newContext();

    try {
      id = await crearJugador(nombre, 'paquete');
      await aplicarSesion(page, jugador.email, jugador.password);
      const alta = await peticionApp(page, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'federado' });
      expect(alta.status, 'La objeción a federado se crea').toBe(201);

      const pagina2 = await segundo.newPage();
      await aplicarSesion(pagina2, jugador2.email, jugador2.password);
      const alta2 = await peticionApp(pagina2, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'leyenda' });
      expect(alta2.status, 'La segunda objeción se crea').toBe(201);

      await test.step('el banner lleva a la tarjeta y acepta el nivel sugerido', async () => {
        const admin = await entrarAdmin(page);
        const banner = page.getByTestId('banner-objeciones');
        await expect(banner, 'Hay banner de pendientes').toBeVisible();
        await expect(page.getByTestId('banner-objeciones-texto'), 'El texto cuenta las pendientes').toHaveText(/^Tienes \d+ objeci[oó]n(es)? de nivel pendiente(s)?$/);
        const cuenta = Number(await page.getByTestId('contadorFilaObjeciones').getAttribute('data-count'));
        expect(cuenta, 'La fila de Objeciones expone el número de pendientes').toBeGreaterThan(0);
        await expect(page.getByTestId('filaAdminObjeciones-resumen'), 'La fila muestra las pendientes').toContainText(cuenta === 1 ? '1 pendiente' : `${cuenta} pendientes`);
        await page.getByTestId('banner-objeciones-revisar').click();
        await expect(page.getByTestId('seccion-objeciones'), 'Revisar abre la sección').toBeVisible();

        const tarjeta = tarjetaDe(page, nombre).filter({ hasText: 'Cambiar a Federado' });
        await tarjeta.scrollIntoViewIfNeeded();
        await tarjeta.getByTestId('objecion-aceptar').click();
        await expect(page.getByText(`Nivel de ${nombre} actualizado a Federado`), 'Confirma el nivel nuevo').toBeVisible();
        await expect(tarjetaDe(page, nombre), 'Ya no quedan tarjetas de ese jugador').toHaveCount(0);
      });

      await test.step('el nivel cambió y las dos quedaron resueltas sin cooldown', async () => {
        const detalle = await peticionApp(page, 'GET', `/api/jugadores/${id}`);
        const texto = await detalle.text();
        expect(texto, 'La ficha pública tiene el nivel aceptado').toContain('federado');
        const filas = await objecionesDe(id!);
        expect(filas.map((fila) => fila.estado).sort(), 'Una aceptada y la otra rechazada').toEqual(['aceptada', 'rechazada']);
        expect(filas.every((fila) => fila.omite_cooldown && fila.resolved_at && fila.resolved_by), 'Van resueltas y sin cooldown').toBe(true);

        const pagina2 = segundo.pages()[0];
        const otra = await peticionApp(pagina2, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'paquete' });
        expect(otra.status, 'Quien no coincidió puede objetar el nivel nuevo').toBe(201);
      });
    } finally {
      await segundo.close();
      if (id != null) await borrarFila('jugadores', id);
    }
  });

  test('rechazar mantiene el nivel y abre el cooldown', async ({ page }) => {
    test.setTimeout(120000);
    const nombre = `Rechazo ${Date.now()}`;
    let id: number | null = null;

    try {
      id = await crearJugador(nombre, 'paquete');
      await aplicarSesion(page, jugador.email, jugador.password);
      const alta = await peticionApp(page, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'federado', motivo: 'No cuadra' });
      expect(alta.status, 'La objeción se crea').toBe(201);

      await test.step('el admin rechaza esa tarjeta', async () => {
        const admin = await entrarAdmin(page);
        await admin.abrirPlantilla();
        const tarjeta = tarjetaDe(page, nombre);
        await expect(tarjeta, 'La tarjeta del jugador creado está').toBeVisible();
        await expect(tarjeta.getByTestId('objecion-motivo-admin'), 'Muestra el motivo creado').toHaveText('No cuadra');
        await tarjeta.getByTestId('objecion-rechazar').click();
        await expect(page.getByText('Objeción rechazada'), 'Confirma el rechazo').toBeVisible();
        await expect(tarjetaDe(page, nombre), 'La tarjeta desaparece').toHaveCount(0);
      });

      await test.step('el nivel no cambia y no se puede repetir todavía', async () => {
        const detalle = await peticionApp(page, 'GET', `/api/jugadores/${id}`);
        expect(await detalle.text(), 'El nivel sigue siendo el del alta').toContain('paquete');
        const filas = await objecionesDe(id!);
        expect(filas, 'Queda una objeción').toHaveLength(1);
        expect(filas[0].estado, 'Está rechazada').toBe('rechazada');
        expect(filas[0].omite_cooldown, 'El rechazo explícito sí cuenta para el cooldown').toBe(false);
        expect(filas[0].resolved_by, 'Guarda quién la resolvió').toBeTruthy();

        await aplicarSesion(page, jugador.email, jugador.password);
        const repetida = await peticionApp(page, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'leyenda' });
        expect(repetida.status, 'El cooldown responde 429').toBe(429);
        const cuerpo = await repetida.json();
        expect(cuerpo.code, 'El código es cooldown').toBe('cooldown');
        expect(cuerpo.error, 'El mensaje nombra al jugador creado').toContain(nombre);

        await page.goto(`/jugadorDetalle/${id}`);
        await expect(page.getByTestId('objecion-cooldown'), 'La ficha explica el cooldown').toContainText(nombre);
        await expect(page.getByTestId('boton-objetar'), 'No vuelve el botón').toHaveCount(0);
      });
    } finally {
      if (id != null) await borrarFila('jugadores', id);
    }
  });

  test('cambiar el nivel a mano resuelve las pendientes sin cooldown', async ({ page }) => {
    test.setTimeout(120000);
    const nombre = `Manual ${Date.now()}`;
    let id: number | null = null;

    try {
      id = await crearJugador(nombre, 'paquete');
      await aplicarSesion(page, jugador.email, jugador.password);
      const alta = await peticionApp(page, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'federado' });
      expect(alta.status, 'La objeción se crea').toBe(201);

      await test.step('la edición del admin cierra la tarjeta', async () => {
        const admin = await entrarAdmin(page);
        await admin.abrirPlantilla();
        await admin.inputBuscarJugador.fill(nombre);
        const fila = page.getByTestId('filaJugadorAdmin').filter({ hasText: nombre });
        await fila.getByTestId('editarJugador').click();
        await page.getByTestId('nivelEdicion-leyenda').click();
        await admin.buttonGuardarJugador.click();
        await expect(page.getByText('Jugador actualizado'), 'Guarda la ficha').toBeVisible();
        await expect(tarjetaDe(page, nombre), 'La objeción ya no está pendiente').toHaveCount(0);
      });

      await test.step('queda rechazada sin cooldown y se puede objetar otra vez', async () => {
        const filas = await objecionesDe(id!);
        const resueltas = filas.filter((fila) => fila.nivel_sugerido === 'federado' && fila.estado !== 'pendiente');
        expect(resueltas.length, 'La objeción original está resuelta').toBeGreaterThan(0);
        expect(resueltas.every((fila) => fila.estado === 'rechazada'), 'No coincidía con Leyenda').toBe(true);
        expect(resueltas.every((fila) => fila.omite_cooldown), 'El cambio manual no abre cooldown').toBe(true);
        expect(resueltas.every((fila) => fila.resolved_at && fila.resolved_by), 'Tiene fecha y autor').toBe(true);

        await aplicarSesion(page, jugador.email, jugador.password);
        const otra = await peticionApp(page, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'paquete' });
        expect(otra.status, 'Puede objetar el nivel nuevo enseguida').toBe(201);
      });
    } finally {
      if (id != null) await borrarFila('jugadores', id);
    }
  });

  test('la tarjeta avisa si el nivel vivo ya no es el de la objeción', async ({ page, browser }) => {
    test.setTimeout(120000);
    const nombre = `Aviso ${Date.now()}`;
    let id: number | null = null;
    const segundo = await browser.newContext();

    try {
      id = await crearJugador(nombre, 'paquete');
      await aplicarSesion(page, jugador.email, jugador.password);
      expect((await peticionApp(page, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'federado' })).status, 'Primera objeción creada').toBe(201);

      const pagina2 = await segundo.newPage();
      await aplicarSesion(pagina2, jugador2.email, jugador2.password);
      expect((await peticionApp(pagina2, 'POST', `/api/jugadores/${id}/objeciones`, { nivel_sugerido: 'leyenda' })).status, 'Segunda objeción creada').toBe(201);

      const filas = await objecionesDe(id);
      const deFederado = filas.find((fila) => fila.nivel_sugerido === 'federado');
      const deLeyenda = filas.find((fila) => fila.nivel_sugerido === 'leyenda');
      expect(deFederado && deLeyenda, 'Están las dos pendientes').toBeTruthy();

      const parche = async (objecionId: number, cambios: Record<string, string>) => {
        const respuesta = await adminRest(`/rest/v1/objeciones_nivel?id=eq.${objecionId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify(cambios),
        });
        if (!respuesta.ok) throw new Error(`No se pudo ajustar la objeción (${respuesta.status})`);
      };
      await parche(deFederado!.id, { nivel_actual: 'leyenda' });
      await parche(deLeyenda!.id, { nivel_actual: 'federado', nivel_sugerido: 'paquete' });

      await test.step('muestra el aviso y solo el botón que cambia algo', async () => {
        const admin = await entrarAdmin(page);
        await admin.abrirPlantilla();
        const conBoton = tarjetaDe(page, nombre).filter({ hasText: 'Cambiar a Federado' });
        await expect(conBoton.getByTestId('objecion-aviso-nivel'), 'Avisa del nivel vivo').toHaveText('El nivel ya cambió a Paquete');
        await expect(conBoton.getByTestId('objecion-aceptar'), 'El sugerido sigue siendo distinto').toBeVisible();

        const sinBoton = tarjetaDe(page, nombre).filter({ hasText: 'Paquete' }).filter({ hasNotText: 'Cambiar a Federado' });
        await expect(sinBoton.getByTestId('objecion-aviso-nivel'), 'También avisa en la otra').toHaveText('El nivel ya cambió a Paquete');
        await expect(sinBoton.getByTestId('objecion-aceptar'), 'No ofrece cambiar al nivel que ya tiene').toHaveCount(0);
        await expect(sinBoton.getByTestId('objecion-rechazar'), 'Rechazar sigue disponible').toBeVisible();
      });
    } finally {
      await segundo.close();
      if (id != null) await borrarFila('jugadores', id);
    }
  });
});

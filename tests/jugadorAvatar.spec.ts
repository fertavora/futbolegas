import { expect, test, type Locator, type Page } from '@playwright/test';
import { jugadorAvatarSrc, LOGO_AVATAR_FILENAME } from '@/lib/jugadorAvatar';
import { altaJugadorDePrueba } from './helpers/altaJugador';
import { irA } from './helpers/irA';
import { borrarFila, crearPartidoDePrueba, headersAdmin } from './helpers/partidoDePrueba';
import { HomePage, JugadorDetallePage } from './pageobjects';

// Local y QA resuelven {id}.png a randomuser.me. El CI del PR exporta
// NEXT_PUBLIC_AVATAR_LOGO=1 y ahí la misma foto es el logo: el runner y
// `yarn dev` tienen que ver el mismo valor. Se apaga el flag de producción
// para que un .env.local no pida /jugadores/{id}.png. El unitario cubre ese flag.
const FLAG = 'NEXT_PUBLIC_FOTOS_REALES';
const LOGO_FLAG = 'NEXT_PUBLIC_AVATAR_LOGO';

type JugadorApi = { id: number; avatar_image: string };

function srcDecodificado(src: string | null, srcset: string | null): string {
  let valor = `${src ?? ''} ${srcset ?? ''}`;
  for (let i = 0; i < 2; i += 1) {
    try {
      const siguiente = decodeURIComponent(valor);
      if (siguiente === valor) break;
      valor = siguiente;
    } catch {
      break;
    }
  }
  return valor;
}

async function urlDelAvatar(avatar: Locator): Promise<string> {
  return srcDecodificado(await avatar.getAttribute('src'), await avatar.getAttribute('srcset'));
}

function esArchivoId(avatarImage: string | null | undefined): boolean {
  const filename = avatarImage?.split('/').pop()?.trim() ?? '';
  return /^\d+\.png$/.test(filename);
}

function vigilarImagenes(page: Page, fragmentos: Set<string>, prohibirRandomuser: boolean) {
  const fallos: string[] = [];
  const pedidosProhibidos: string[] = [];
  const fotoReal = /\/jugadores\/\d+\.png|jugadores%2F\d+\.png/;

  page.on('request', (request) => {
    const url = request.url();
    if (fotoReal.test(url)) pedidosProhibidos.push(url);
    if (prohibirRandomuser && url.includes('randomuser.me')) pedidosProhibidos.push(url);
  });

  // Solo las fotos que el test afirma. El resto del listado también pide
  // retratos; un fallo ajeno no debe tumbar la aserción.
  page.on('response', (response) => {
    const url = decodeURIComponent(response.url());
    if (!url.includes('/_next/image')) return;
    if (![...fragmentos].some((fragmento) => url.includes(fragmento))) return;
    if (response.status() === 304) return;
    const contentType = response.headers()['content-type'] ?? '';
    if (response.ok() && contentType.startsWith('image/')) return;
    fallos.push(`${response.status()} ${contentType} ${response.url()}`);
  });

  return { fallos, pedidosProhibidos };
}

async function anchoDeImagen(avatar: Locator): Promise<number> {
  return avatar.evaluate(async (img: { complete: boolean; naturalWidth: number; decode: () => Promise<void> }) => {
    try {
      if (!img.complete || img.naturalWidth === 0) await img.decode();
    } catch {
      return 0;
    }
    return img.naturalWidth;
  });
}

// naturalWidth cubre que el optimizador devolvió bytes decodificables.
// Se hace scroll para que el lazy load arranque, y el poll absorbe la latencia
// de randomuser.me. Si ese host no responde, el poll falla a propósito.
async function esperarRetrato(avatar: Locator, mensaje: string) {
  await avatar.scrollIntoViewIfNeeded();
  await expect.poll(async () => {
    const ancho = await anchoDeImagen(avatar);
    return ancho > 0 ? 'ok' : 'pendiente';
  }, {
    timeout: 20000,
    intervals: [200, 400, 800, 1600],
    message: mensaje,
  }).toBe('ok');
}

test.describe('Avatar de jugador', () => {
  test('la foto de archivo no pide el PNG real: en el CI del PR es el logo y fuera es un dummy', async ({ page }) => {
    test.setTimeout(90000);
    const nombre = `Sin Foto ${Date.now()}`;
    // dorsal >= 10000: en QA la política de DELETE de jugadores solo cubre ese rango.
    const dorsal = 10000 + (Date.now() % 50000);
    const flagPrevio = process.env[FLAG];
    delete process.env[FLAG];
    const usaLogo = process.env[LOGO_FLAG] === '1';
    let jugadorId: number | null = null;
    let partidoId: number | null = null;
    let referencia: JugadorApi | null = null;

    try {
      await test.step('el filename {id}.png se traduce según el entorno, y el logo sigue en la raíz', async () => {
        if (usaLogo) {
          expect(jugadorAvatarSrc('12.png'), 'En el CI del PR la foto de archivo es el logo').toBe(`/${LOGO_AVATAR_FILENAME}`);
          expect(jugadorAvatarSrc('1.png'), 'Cualquier {id}.png del CI es el mismo logo').toBe(`/${LOGO_AVATAR_FILENAME}`);
        } else {
          expect(jugadorAvatarSrc('12.png'), 'Fuera del CI una foto de archivo debe salir de randomuser').toBe(
            'https://randomuser.me/api/portraits/men/12.jpg',
          );
          expect(jugadorAvatarSrc('1.png'), 'El mismo id siempre da el mismo retrato').toBe(
            'https://randomuser.me/api/portraits/men/1.jpg',
          );
        }
        expect(jugadorAvatarSrc(LOGO_AVATAR_FILENAME), 'El logo debe servirse desde la raíz de public').toBe(`/${LOGO_AVATAR_FILENAME}`);
        expect(jugadorAvatarSrc(null), 'Sin filename debe usarse el logo').toBe(`/${LOGO_AVATAR_FILENAME}`);
        expect(jugadorAvatarSrc(''), 'Un filename vacío debe usarse el logo').toBe(`/${LOGO_AVATAR_FILENAME}`);
      });

      await test.step('el alta no pide foto y el default de la columna es el logo', async () => {
        const createRes = await altaJugadorDePrueba(page, nombre, dorsal);
        const createBody = await createRes.text();
        expect(createRes.ok(), `El alta de un jugador sin foto debe responder OK (${createRes.status()} ${createBody})`).toBeTruthy();

        const listRes = await page.request.get('/api/jugadores');
        expect(listRes.ok(), 'El listado de jugadores debe responder OK').toBeTruthy();
        const list = await listRes.json();
        const jugadores = list.data as Array<JugadorApi & { nombre: string }>;
        const creado = jugadores.find((jugador) => jugador.nombre === nombre);
        expect(creado, 'El jugador recién creado debe aparecer en el listado').toBeTruthy();
        jugadorId = creado!.id;
        expect(creado!.avatar_image, 'Un alta sin foto debe guardar el logo').toBe(LOGO_AVATAR_FILENAME);

        const detailRes = await page.request.get(`/api/jugadores/${jugadorId}`);
        expect(detailRes.ok(), 'El detalle del jugador debe responder OK').toBeTruthy();
        const detail = await detailRes.json();
        expect(detail.data[0].avatar_image, 'El detalle debe devolver el logo').toBe(LOGO_AVATAR_FILENAME);

        const clasificacionRes = await page.request.get('/api/clasificacion');
        const clasificacionBody = await clasificacionRes.text();
        expect(
          clasificacionRes.ok(),
          `La clasificación debe responder OK (${clasificacionRes.status()} ${clasificacionBody})`,
        ).toBeTruthy();
        const clasificacion = JSON.parse(clasificacionBody) as { data: JugadorApi[] };
        const filaNueva = clasificacion.data.find((jugador) => jugador.id === jugadorId);
        const filaReferencia = clasificacion.data.find((jugador) => jugador.id !== jugadorId && esArchivoId(jugador.avatar_image));
        expect(filaNueva, 'La clasificación debe incluir al jugador nuevo').toBeTruthy();
        expect(filaReferencia, 'La clasificación debe incluir un jugador con avatar {id}.png').toBeTruthy();
        referencia = { id: filaReferencia!.id, avatar_image: filaReferencia!.avatar_image };
        expect(filaNueva!.avatar_image, 'La clasificación debe incluir el logo del jugador nuevo').toBe(LOGO_AVATAR_FILENAME);
        const enListado = jugadores.find((jugador) => jugador.id === referencia!.id);
        expect(enListado?.avatar_image, 'El listado debe repetir el avatar_image de la clasificación').toBe(referencia.avatar_image);
      });

      await test.step('las alineaciones devuelven el filename guardado, no la URL', async () => {
        expect(jugadorId, 'El alta debe haber dejado el id del jugador').not.toBeNull();
        expect(referencia, 'El jugador con foto debe haberse leído de la API').toBeTruthy();
        const partido = await crearPartidoDePrueba(page);
        partidoId = partido.id;

        const alineacionRes = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/alineaciones`, {
          method: 'POST',
          headers: await headersAdmin(),
          body: JSON.stringify([
            { partido_id: partidoId, jugador_id: jugadorId, equipo_id: partido.equipo2Id, puntos: 0 },
            { partido_id: partidoId, jugador_id: referencia!.id, equipo_id: partido.equipo1Id, puntos: 0 },
          ]),
        });
        const alineacionBody = await alineacionRes.text();
        expect(alineacionRes.ok, `Las alineaciones de prueba deben crearse (${alineacionRes.status} ${alineacionBody})`).toBeTruthy();

        const apiRes = await page.request.get(`/api/partidos/${partidoId}/alineaciones`);
        expect(apiRes.ok(), 'El endpoint de alineaciones debe responder OK').toBeTruthy();
        const api = await apiRes.json();
        const alineacionNueva = api.data.alineaciones.find((alineacion: { jugador: { id: number } }) => alineacion.jugador.id === jugadorId);
        const alineacionReferencia = api.data.alineaciones.find((alineacion: { jugador: { id: number } }) => alineacion.jugador.id === referencia!.id);
        expect(alineacionNueva, 'La alineación debe incluir al jugador nuevo').toBeTruthy();
        expect(alineacionReferencia, 'La alineación debe incluir al jugador con foto').toBeTruthy();
        expect(alineacionNueva.jugador.avatar_image, 'La alineación del jugador nuevo debe traer el logo').toBe(LOGO_AVATAR_FILENAME);
        expect(alineacionReferencia.jugador.avatar_image, 'La alineación debe traer el filename guardado').toBe(referencia!.avatar_image);
      });

      const fragmentos = new Set<string>([LOGO_AVATAR_FILENAME]);
      const vigilancia = vigilarImagenes(page, fragmentos, usaLogo);

      await test.step('un jugador sin foto renderiza el logo y no pide un PNG de jugador', async () => {
        const detalle = new JugadorDetallePage(page);
        await detalle.goto(jugadorId!);
        await detalle.isReady();
        await expect(detalle.nombre, 'La ficha del alta muestra el nombre creado por el test').toHaveText(nombre);
        const url = await urlDelAvatar(detalle.avatar);
        expect(url, 'La imagen debe ser el logo').toContain(`/${LOGO_AVATAR_FILENAME}`);
        expect(url, 'La imagen no debe apuntar a /jugadores/{id}.png').not.toContain(`/jugadores/${jugadorId}.png`);
        await esperarRetrato(detalle.avatar, 'El logo debe decodificarse como imagen');
      });

      await test.step('una foto de archivo no pide el PNG: en el CI es el logo y fuera un retrato', async () => {
        expect(referencia, 'El jugador con foto debe haberse leído de la API').toBeTruthy();
        const esperado = jugadorAvatarSrc(referencia!.avatar_image);
        fragmentos.add(esperado);
        const detalle = new JugadorDetallePage(page);
        await detalle.goto(referencia!.id);
        await detalle.isReady();
        await expect(detalle.nombre, 'La ficha muestra algún nombre').not.toBeEmpty();
        const url = await urlDelAvatar(detalle.avatar);
        if (usaLogo) {
          expect(esperado, 'En el CI la foto de archivo se pinta con el logo').toBe(`/${LOGO_AVATAR_FILENAME}`);
          expect(url, 'La ficha no debe llamar a randomuser').not.toContain('randomuser.me');
        } else {
          expect(esperado, 'La expectativa tiene que ser un retrato de randomuser').toContain('https://randomuser.me/api/portraits/');
        }
        expect(url, 'La imagen debe usar la ruta resuelta del filename').toContain(esperado);
        expect(url, 'La imagen no debe apuntar al PNG real').not.toMatch(/\/jugadores\/\d+\.png/);
        await esperarRetrato(
          detalle.avatar,
          usaLogo
            ? 'El logo debe decodificarse como imagen'
            : 'El retrato de randomuser.me debe decodificarse. Si falla, ese host no respondió una imagen.',
        );
      });

      await test.step('la plantilla muestra la ruta resuelta y el logo del alta', async () => {
        expect(referencia, 'El jugador con foto debe haberse leído de la API').toBeTruthy();
        await irA(page, '/jugadores');
        await page.waitForURL('**/jugadores');
        await page.getByTestId('jugadores-table').waitFor({ timeout: 30000 });

        const filaNueva = page.getByTestId('jugadores-row').filter({ hasText: nombre });
        await expect(filaNueva, 'La plantilla debe mostrar el alta sin foto').toHaveCount(1);
        const urlNueva = await urlDelAvatar(filaNueva.getByTestId('jugador-avatar'));
        expect(urlNueva, 'El alta sin foto debe usar el logo').toContain(`/${LOGO_AVATAR_FILENAME}`);
        expect(urlNueva, 'El alta sin foto no debe apuntar a un PNG de jugador').not.toContain(`/jugadores/${jugadorId}.png`);

        const filas = page.getByTestId('jugadores-row');
        const total = await filas.count();
        expect(total, 'La plantilla debe listar jugadores').toBeGreaterThan(0);
        const urls = await Promise.all(
          Array.from({ length: total }, (_, index) => urlDelAvatar(filas.nth(index).getByTestId('jugador-avatar'))),
        );
        const esperado = jugadorAvatarSrc(referencia!.avatar_image);
        expect(
          urls.some((url) => url.includes(esperado)),
          'La plantilla debe incluir el retrato del filename guardado',
        ).toBeTruthy();
        expect(
          urls.some((url) => /\/jugadores\/\d+\.png/.test(url)),
          'La plantilla no debe apuntar a un PNG de /jugadores',
        ).toBeFalsy();
        if (usaLogo) {
          expect(
            urls.some((url) => url.includes('randomuser.me')),
            'En el CI la plantilla no debe usar randomuser',
          ).toBeFalsy();
        }
      });

      await test.step('el podio usa el retrato resuelto y no el PNG real', async () => {
        const clasificacionRes = await page.request.get('/api/clasificacion');
        const clasificacionBody = await clasificacionRes.text();
        expect(
          clasificacionRes.ok(),
          `La clasificación del podio debe responder OK (${clasificacionRes.status()} ${clasificacionBody})`,
        ).toBeTruthy();
        const top = (JSON.parse(clasificacionBody).data as JugadorApi[]).slice(0, 3);
        expect(top.length, 'El podio necesita tres puestos de la clasificación').toBe(3);
        for (const jugador of top) fragmentos.add(jugadorAvatarSrc(jugador.avatar_image));

        const home = new HomePage(page);
        await home.goto();
        await home.isReady();
        const podio = home.divClasificacion.getByTestId('jugador-avatar');
        await expect(podio, 'El podio debe mostrar tres avatares').toHaveCount(3);
        await podio.first().scrollIntoViewIfNeeded();
        const urls = await Promise.all(
          Array.from({ length: 3 }, (_, index) => urlDelAvatar(podio.nth(index))),
        );
        for (const jugador of top) {
          const esperado = jugadorAvatarSrc(jugador.avatar_image);
          expect(
            urls.some((url) => url.includes(esperado)),
            'Cada filename del podio debe aparecer como retrato resuelto, sin depender del orden de las filas',
          ).toBeTruthy();
        }
        expect(
          urls.some((url) => /\/jugadores\/\d+\.png/.test(url)),
          'El podio no debe apuntar a un PNG de /jugadores',
        ).toBeFalsy();
        if (usaLogo) {
          expect(
            urls.some((url) => url.includes('randomuser.me')),
            'En el CI el podio no debe usar randomuser',
          ).toBeFalsy();
        }
        await Promise.all(
          [0, 1, 2].map((index) => esperarRetrato(
            podio.nth(index),
            'El avatar del podio debe decodificarse como imagen',
          )),
        );
      });

      await test.step('next/image no recibe HTML ni un PNG real de jugador', async () => {
        expect(
          vigilancia.pedidosProhibidos,
          usaLogo
            ? 'No debe pedirse /jugadores/{id}.png ni randomuser.me'
            : 'No debe pedirse /jugadores/{id}.png',
        ).toEqual([]);
        expect(vigilancia.fallos, 'next/image no debe fallar con text/html ni un status de error').toEqual([]);
      });
    } finally {
      if (flagPrevio === undefined) delete process.env[FLAG];
      else process.env[FLAG] = flagPrevio;
      if (partidoId != null) await borrarFila('partidos', partidoId);
      if (jugadorId != null) await borrarFila('jugadores', jugadorId);
    }
  });
});

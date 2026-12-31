import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { MENSAJE_ENDPOINT_NO_PERMITIDO } from '@/lib/endpointPushPermitido';
import { entregarNotificaciones } from '@/lib/entregaPush';
import { RUTAS_PWA_PUBLICAS } from '@/lib/pwaPublica';
import {
  casoNotificaciones,
  debeMostrarAvisoNotificaciones,
  esIOS,
  esNavegadorIntegrado,
  type EntornoPush,
} from '@/lib/deteccionPush';
import {
  JUGADORES_QUE_FALTAN_POR_BAJA,
  endpointCaducado,
  filasPush,
  fraseFaltan,
  mensajeBaja,
  mensajeCambioHora,
  debeAvisarAdminConcedido,
  mensajeAdminConcedido,
  mensajeNotificacionPrueba,
  mensajePartidoCancelado,
  mensajePartidoCreado,
  mensajeResultadoPartido,
  suscripcionesDestino,
  type SuscripcionDestino,
} from '@/lib/pushMensajes';
import { mismaHoraLiga } from '@/lib/notificaciones';
import { marcarEnvioPrueba, puedeEnviarPrueba, rechazoDePrueba, reiniciarLimitePushPrueba } from '@/lib/limitePushPrueba';
import { cuentaJugadorPrincipal, cuentaJugadorSecundario, cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import { adminRest } from './helpers/adminRest';
import { irA } from './helpers/irA';
import { esperarSesionAsentada } from './helpers/esperarSesionAsentada';
import { AccesoJugadoresPage, AdministracionPage, HeaderPage, HomePage } from './pageobjects';

const cuenta = cuentaJugadorSecundario();
const otraCuenta = cuentaJugadorPrincipal();

const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.43 Mobile Safari/537.36';
const WHATSAPP_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/24.10.0';
const INSTAGRAM_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.43 Mobile Safari/537.36 Instagram 312.0.0.0.0';
const JUEVES = '2026-11-26T21:00:00';
const NOMBRE_APP_INSTALADA = 'Futbolegas';

function pngRgba(bytes: Buffer): { width: number; height: number; colorType: number; pixels: Buffer } {
  const firma = bytes.subarray(0, 8).toString('hex');
  if (firma !== '89504e470d0a1a0a') throw new Error('no es un PNG');
  let off = 8;
  let width = 0;
  let height = 0;
  let colorType = -1;
  const idats: Buffer[] = [];
  while (off + 8 <= bytes.length) {
    const len = bytes.readUInt32BE(off);
    off += 4;
    const type = bytes.toString('ascii', off, off + 4);
    off += 4;
    const data = bytes.subarray(off, off + len);
    off += len + 4;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') {
      idats.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!channels || !width || !height) throw new Error('PNG no decodificable');
  const inflated = inflateSync(Buffer.concat(idats));
  const stride = width * channels;
  const pixels = Buffer.alloc(height * stride);
  let src = 0;
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = inflated[src++];
    const row = inflated.subarray(src, src + stride);
    src += stride;
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? out[i - channels] : 0;
      const up = prev[i];
      const ul = i >= channels ? prev[i - channels] : 0;
      let value = row[i];
      if (filter === 1) value = (value + left) & 255;
      else if (filter === 2) value = (value + up) & 255;
      else if (filter === 3) value = (value + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) {
        const paeth = left + up - ul;
        const pa = Math.abs(paeth - left);
        const pb = Math.abs(paeth - up);
        const pc = Math.abs(paeth - ul);
        const pred = pa <= pb && pa <= pc ? left : pb <= pc ? up : ul;
        value = (value + pred) & 255;
      }
      out[i] = value;
    }
    prev = Buffer.from(out);
  }
  return { width, height, colorType, pixels };
}

function entorno(parcial: Partial<EntornoPush> & Pick<EntornoPush, 'userAgent'>): EntornoPush {
  return {
    platform: '',
    maxTouchPoints: 0,
    standalone: false,
    pushSoportado: false,
    permiso: 'unsupported',
    ...parcial,
  };
}

function endpointDePrueba(): string {
  return `https://updates.push.services.mozilla.com/wpush/v2/${crypto.randomUUID()}`;
}

function sub(parcial: Partial<SuscripcionDestino> & Pick<SuscripcionDestino, 'endpoint' | 'userId'>): SuscripcionDestino {
  return {
    p256dh: 'clavep256',
    auth: 'claveauth',
    jugadorId: null,
    esAdmin: false,
    ...parcial,
  };
}

async function entrarJugador(page: Page, email = cuenta.email, password = cuenta.password) {
  const acceso = new AccesoJugadoresPage(page);
  await acceso.goto();
  await acceso.entrar(email, password);
  await page.waitForURL((url) => url.pathname !== '/acceso-jugadores');
  return esperarSesionAsentada(page);
}

async function abrirPanel(header: HeaderPage) {
  await header.abrirMenu();
  await expect(header.menuNotificaciones, 'El menú muestra Notificaciones').toBeVisible();
  await header.menuNotificaciones.click();
  await expect(header.panelNotificaciones, 'Se abre el panel de notificaciones').toBeVisible();
}

async function emularPantalla(page: Page, standalone: boolean) {
  await page.addInitScript((instalada: boolean) => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      if (query.includes('display-mode')) {
        return {
          matches: query.includes('standalone') ? instalada : false,
          media: query,
          onchange: null,
          addListener() {},
          removeListener() {},
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent() { return false; },
        } as MediaQueryList;
      }
      return original(query);
    };
    if (instalada) {
      try {
        Object.defineProperty(window.navigator, 'standalone', { configurable: true, get: () => true });
      } catch {
        // Safari real ya expone standalone; el media query basta.
      }
    }
  }, standalone);
}

async function emularPush(page: Page, flags: { permiso: NotificationPermission; suscrito: boolean; endpoint: string }) {
  // El config sustituye register por un aviso. Este script corre después,
  // en el init de la página, y deja un pushManager falso. sw.js no llega
  // a controlar el documento, así que las peticiones autenticadas siguen
  // saliendo del navegador.
  await page.addInitScript((opciones) => {
    const estado = { permiso: opciones.permiso, suscrito: opciones.suscrito, peticiones: 0 };
    (window as unknown as { __pushEstado: typeof estado }).__pushEstado = estado;
    const suscripcion = {
      endpoint: opciones.endpoint,
      toJSON() {
        return {
          endpoint: opciones.endpoint,
          keys: { p256dh: 'clavep256depurueba', auth: 'claveauthdeprueba' },
        };
      },
      async unsubscribe() {
        estado.suscrito = false;
        return true;
      },
    };
    class Notificacion {
      static get permission() {
        return estado.permiso;
      }
      static requestPermission() {
        estado.peticiones += 1;
        if (estado.permiso !== 'denied') estado.permiso = 'granted';
        return Promise.resolve(estado.permiso);
      }
    }
    try {
      Object.defineProperty(window, 'Notification', { configurable: true, writable: true, value: Notificacion });
    } catch {
      (window as unknown as { Notification: unknown }).Notification = Notificacion;
    }
    try {
      Object.defineProperty(window, 'PushManager', { configurable: true, value: function PushManager() {} });
    } catch {
      (window as unknown as { PushManager: unknown }).PushManager = function PushManager() {};
    }
    const registro = {
      pushManager: {
        getSubscription: async () => (estado.suscrito ? suscripcion : null),
        subscribe: async () => {
          estado.suscrito = true;
          return suscripcion;
        },
      },
    };
    const sw = navigator.serviceWorker;
    Object.defineProperty(sw, 'register', { configurable: true, value: async () => registro });
    Object.defineProperty(sw, 'getRegistration', { configurable: true, value: async () => registro });
  }, flags);
}

async function peticionesDePermiso(page: Page) {
  return page.evaluate(() => (
    (window as unknown as { __pushEstado?: { peticiones: number } }).__pushEstado?.peticiones ?? 0
  ));
}

test('la detección elige el paso y las bajas no avisan a quien se va', () => {
  const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
  const chromeIos = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1';

  expect(esIOS(entorno({ userAgent: safari })), 'Un iPhone es iOS').toBeTruthy();
  expect(esIOS(entorno({ userAgent: CHROME_ANDROID })), 'Android no es iOS').toBeFalsy();
  expect(esIOS(entorno({ userAgent: 'Macintosh', platform: 'MacIntel', maxTouchPoints: 5 })), 'Un iPad que se anuncia como Mac sigue siendo iOS').toBeTruthy();
  expect(esNavegadorIntegrado(entorno({ userAgent: WHATSAPP_IOS })), 'WhatsApp es un navegador integrado').toBeTruthy();
  expect(esNavegadorIntegrado(entorno({ userAgent: INSTAGRAM_ANDROID })), 'Instagram en Android también lo es').toBeTruthy();
  expect(esNavegadorIntegrado(entorno({ userAgent: chromeIos })), 'Chrome en iOS no es un navegador integrado').toBeFalsy();
  expect(esNavegadorIntegrado(entorno({ userAgent: safari })), 'Safari no es un navegador integrado').toBeFalsy();

  expect(
    casoNotificaciones(entorno({ userAgent: safari, pushSoportado: true, permiso: 'default' }), false),
    'En Safari, sin instalar, tocan las instrucciones',
  ).toBe('ios-instalar');
  expect(
    casoNotificaciones(entorno({ userAgent: chromeIos }), false),
    'Chrome en iOS, sin instalar, usa las mismas instrucciones',
  ).toBe('ios-instalar');
  expect(
    casoNotificaciones(entorno({ userAgent: safari, standalone: true, pushSoportado: true, permiso: 'default' }), false),
    'Abierta desde el icono, ya se puede activar',
  ).toBe('activar');
  expect(
    casoNotificaciones(entorno({ userAgent: WHATSAPP_IOS, standalone: true, pushSoportado: true, permiso: 'default' }), false),
    'El navegador integrado manda sobre el resto',
  ).toBe('navegador-integrado');
  expect(
    casoNotificaciones(entorno({ userAgent: CHROME_ANDROID, pushSoportado: true, permiso: 'denied' }), false),
    'Con el permiso bloqueado no se vuelve a pedir',
  ).toBe('permiso-denegado');
  expect(
    casoNotificaciones(entorno({ userAgent: CHROME_ANDROID, pushSoportado: true, permiso: 'granted' }), true),
    'Con suscripción activa el estado es activado',
  ).toBe('activado');
  expect(
    casoNotificaciones(entorno({ userAgent: CHROME_ANDROID, pushSoportado: false, permiso: 'default' }), false),
    'Sin Push el navegador no sirve',
  ).toBe('no-soportado');

  expect(debeMostrarAvisoNotificaciones({
    esJugador: true,
    tieneAlgunPartido: false,
    cerrado: false,
    caso: 'activar',
  }), 'Sin ningún partido no se sugiere activar').toBeFalsy();
  expect(debeMostrarAvisoNotificaciones({
    esJugador: true,
    tieneAlgunPartido: true,
    cerrado: true,
    caso: 'ios-instalar',
  }), 'Si ya cerró el aviso, no vuelve').toBeFalsy();
  expect(debeMostrarAvisoNotificaciones({
    esJugador: true,
    tieneAlgunPartido: true,
    cerrado: false,
    caso: 'activar',
  }), 'Con un partido y push disponible se sugiere').toBeTruthy();
  expect(debeMostrarAvisoNotificaciones({
    esJugador: true,
    tieneAlgunPartido: true,
    cerrado: false,
    caso: 'ios-instalar',
  }), 'Si puede instalar la web, también se sugiere').toBeTruthy();
  expect(debeMostrarAvisoNotificaciones({
    esJugador: false,
    tieneAlgunPartido: true,
    cerrado: false,
    caso: 'activar',
  }), 'Un admin no ve el aviso de jugador').toBeFalsy();
  expect(debeMostrarAvisoNotificaciones({
    esJugador: true,
    tieneAlgunPartido: true,
    cerrado: false,
    caso: 'navegador-integrado',
  }), 'En un navegador integrado no se sugiere').toBeFalsy();
  expect(debeMostrarAvisoNotificaciones({
    esJugador: true,
    tieneAlgunPartido: true,
    cerrado: false,
    caso: 'activado',
  }), 'Si ya están activadas no se sugiere').toBeFalsy();

  const baja = sub({ endpoint: 'https://push.example/baja', userId: 'user-baja', jugadorId: 11 });
  const companero = sub({ endpoint: 'https://push.example/companero', userId: 'user-companero', jugadorId: 12 });
  const fuera = sub({ endpoint: 'https://push.example/fuera', userId: 'user-fuera', jugadorId: 13 });
  const admin = sub({ endpoint: 'https://push.example/admin', userId: 'user-admin', esAdmin: true });
  const adminQueSeVa = sub({ endpoint: 'https://push.example/admin-baja', userId: 'user-baja', esAdmin: true });
  const repetida = sub({ endpoint: 'https://push.example/companero', userId: 'user-companero', jugadorId: 12 });
  const todas = [baja, companero, fuera, admin, adminQueSeVa, repetida];

  const deLaBaja = suscripcionesDestino({
    tipo: 'baja',
    apuntados: [11, 12],
    jugadorBajaId: 11,
    userIdBaja: 'user-baja',
  }, todas);
  const endpointsBaja = deLaBaja.map((item) => item.endpoint);
  expect(endpointsBaja, 'Quien se da de baja no recibe el aviso').not.toContain(baja.endpoint);
  expect(endpointsBaja, 'Tampoco lo recibe si esa cuenta es de admin').not.toContain(adminQueSeVa.endpoint);
  expect(endpointsBaja, 'El compañero apuntado sí lo recibe').toContain(companero.endpoint);
  expect(endpointsBaja, 'Un admin suscrito sí lo recibe').toContain(admin.endpoint);
  expect(endpointsBaja, 'Quien no está apuntado también puede ocupar el hueco').toContain(fuera.endpoint);
  expect(endpointsBaja.filter((item) => item === companero.endpoint), 'Un mismo endpoint no se avisa dos veces').toHaveLength(1);

  expect(
    suscripcionesDestino({ tipo: 'alta' }, todas),
    'Apuntar a un jugador no genera envío',
  ).toEqual([]);

  const creados = suscripcionesDestino({ tipo: 'partido_creado' }, todas).map((item) => item.endpoint);
  expect(creados, 'El partido nuevo llega a los jugadores suscritos').toEqual(expect.arrayContaining([
    baja.endpoint,
    companero.endpoint,
    fuera.endpoint,
  ]));
  expect(creados, 'Un admin sin ficha de jugador no entra en el partido nuevo').not.toContain(admin.endpoint);

  const cambio = suscripcionesDestino({ tipo: 'cambio_hora' }, todas).map((item) => item.endpoint);
  expect(cambio, 'El cambio de hora llega a los jugadores suscritos').toEqual(expect.arrayContaining([
    baja.endpoint,
    companero.endpoint,
    fuera.endpoint,
  ]));
  expect(cambio, 'Un admin sin ficha no entra en el cambio de hora').not.toContain(admin.endpoint);
  expect(cambio, 'Quien no está apuntado también lo recibe').toContain(fuera.endpoint);

  expect(endpointCaducado(404), 'Un 404 caduca la suscripción').toBeTruthy();
  expect(endpointCaducado(410), 'Un 410 caduca la suscripción').toBeTruthy();
  expect(endpointCaducado(500), 'Un 500 no borra la suscripción').toBeFalsy();
  expect(filasPush([{ endpoint: 'https://push.example/x' }]), 'Una fila incompleta no se envía').toEqual([]);
  expect(
    filasPush([{
      endpoint: 'https://push.example/s',
      p256dh: 'clavep256',
      auth: 'claveauth',
      user_id: 'user-1',
      jugador_id: '12',
      es_admin: false,
    }])[0]?.jugadorId,
    'Un id de jugador en texto no se descarta',
  ).toBe(12);
  expect(JUGADORES_QUE_FALTAN_POR_BAJA, 'Sin cupo, cada baja cuenta como un jugador').toBe(1);
  expect(fraseFaltan(1), 'Una baja se lee en singular').toBe('Falta 1 jugador');
  expect(fraseFaltan(2), 'Varias bajas se leen en plural').toBe('Faltan 2 jugadores');

  const textoBaja = mensajeBaja('Nerea', JUEVES, 40);
  expect(textoBaja?.body, 'La baja nombra a la persona, el día y la hora').toBe(
    'Baja de Nerea para el partido del jueves 21:00. Falta 1 jugador',
  );
  expect(textoBaja?.url, 'El toque abre ese partido').toBe('/partidoDetalle/40');
  expect(mensajeBaja('Nerea', JUEVES, 40, 2)?.body, 'El plural entra en el texto').toContain('Faltan 2 jugadores');
  const avisoAdmin = mensajeAdminConcedido();
  expect(avisoAdmin.title, 'El alta de admin se titula Permisos de administrador').toBe('Permisos de administrador');
  expect(avisoAdmin.body, 'El cuerpo dice que ya hay acceso a Administración').toBe('Ahora tienes acceso a Administración en Futbolegas.');
  expect(avisoAdmin.url, 'El toque abre Administración').toBe('/administracion');
  expect(debeAvisarAdminConcedido(false, true), 'Solo se avisa al pasar a admin').toBe(true);
  expect(debeAvisarAdminConcedido(true, true), 'Repetir el alta no vuelve a avisar').toBe(false);
  expect(debeAvisarAdminConcedido(true, false), 'Quitar el permiso no avisa').toBe(false);
  const destinoAdmin = suscripcionesDestino(
    { tipo: 'admin_concedido', jugadorId: 12, userId: 'user-companero' },
    todas,
  ).map((item) => item.endpoint);
  expect(destinoAdmin, 'El aviso de admin llega solo a quien recibe el permiso').toEqual([companero.endpoint]);
  expect(destinoAdmin, 'Un admin que no es ese jugador no entra').not.toContain(admin.endpoint);
  expect(mensajePartidoCreado(JUEVES)?.url, 'Un partido nuevo abre el próximo').toBe('/proximoPartido');
  expect(mensajePartidoCreado(JUEVES)?.body, 'El aviso de alta de partido lleva el día').toContain('jueves 26/11 a las 21:00');
  const cambioHora = mensajeCambioHora('2026-08-27T21:30:00', 40);
  expect(cambioHora?.title, 'El título del cambio de hora es Cambio en el partido').toBe('Cambio en el partido');
  expect(cambioHora?.body, 'El cambio de hora dice el día y la hora nuevos').toBe(
    'El partido ha cambiado a jueves 27 a las 21:30',
  );
  expect(cambioHora?.body, 'No menciona la hora anterior').not.toContain('pasa al');
  expect(cambioHora?.url, 'El cambio de hora abre el próximo partido').toBe('/proximoPartido');
  expect(mensajePartidoCancelado(JUEVES)?.body, 'La cancelación dice el día y la hora').toContain('jueves 26/11 a las 21:00');
  expect(mensajePartidoCancelado(JUEVES)?.url, 'La cancelación abre el próximo partido').toBe('/proximoPartido');
  const resultado = mensajeResultadoPartido({
    fecha: '2026-12-04T19:00:00',
    partidoId: 40,
    equipo1: 'Costa',
    equipo2: 'Duna',
    goles1: 5,
    goles2: 3,
  });
  expect(resultado?.title, 'El resultado se titula Resultado del partido').toBe('Resultado del partido');
  expect(resultado?.body, 'El resultado lleva marcador y día').toBe('Costa 5 - 3 Duna (viernes 04/12)');
  expect(resultado?.url, 'El resultado abre la ficha del partido').toBe('/partidoDetalle/40');
  expect(mensajeResultadoPartido({
    fecha: '2026-12-04T19:00:00',
    partidoId: 40,
    equipo1: 'Costa',
    equipo2: ' ',
    goles1: 1,
    goles2: 0,
  })?.body, 'Sin nombre de un equipo queda el marcador y el día').toBe('Partido del viernes 04/12: 1 - 0');
  const deResultado = suscripcionesDestino({ tipo: 'resultado_guardado' }, todas).map((item) => item.endpoint);
  expect(deResultado, 'El resultado llega a los jugadores suscritos, hayan jugado o no').toEqual(expect.arrayContaining([
    baja.endpoint,
    companero.endpoint,
    fuera.endpoint,
  ]));
  expect(deResultado, 'Un admin sin ficha no entra en el resultado').not.toContain(admin.endpoint);
  expect(deResultado.filter((item) => item === companero.endpoint), 'Un mismo endpoint no se avisa dos veces').toHaveLength(1);
  expect(mismaHoraLiga(JUEVES, '2026-11-26T21:00:00+01:00'), 'El sufijo de zona no cuenta como cambio de hora').toBeTruthy();
  expect(mismaHoraLiga(JUEVES, '2026-11-26T22:00:00'), 'Otra hora sí es un cambio').toBeFalsy();
});

test('la notificación de prueba abre el inicio y no se puede repetir al momento', () => {
  reiniciarLimitePushPrueba();
  const aviso = mensajeNotificacionPrueba();
  expect(aviso.title, 'El título identifica la prueba').toBe('Futbolegas: notificación de prueba');
  expect(aviso.body, 'El cuerpo explica para qué sirve').toBe('Si ves esto, te avisaremos de los partidos');
  expect(aviso.url, 'El toque abre el inicio').toBe('/');

  const ahora = 1_700_000_000_000;
  expect(puedeEnviarPrueba('cuenta-a', ahora).ok, 'El primer envío cabe').toBeTruthy();
  marcarEnvioPrueba('cuenta-a', ahora);
  const pronto = puedeEnviarPrueba('cuenta-a', ahora + 29_000);
  expect(pronto.ok, 'Antes de 30 segundos no se puede repetir').toBeFalsy();
  if (!pronto.ok) {
    expect(pronto.esperaMs, 'La espera es el resto de la ventana').toBe(1_000);
  }
  expect(puedeEnviarPrueba('cuenta-b', ahora).ok, 'Otra cuenta no comparte el límite').toBeTruthy();
  expect(puedeEnviarPrueba('cuenta-a', ahora + 30_000).ok, 'Pasados 30 segundos se puede otra vez').toBeTruthy();
});

test('los ficheros de la PWA responden y no llevan secretos', async ({ request }) => {
  for (const ruta of RUTAS_PWA_PUBLICAS) {
    const response = await request.get(ruta);
    expect(response.status(), `${ruta} responde`).toBe(200);
    const type = response.headers()['content-type'] ?? '';
    if (ruta.endsWith('.png')) {
      expect(type, `${ruta} es una imagen`).toContain('image/');
    }
  }

  const manifestResponse = await request.get('/manifest.webmanifest');
  const manifest = await manifestResponse.json() as {
    display?: string;
    icons?: { src?: string; sizes?: string; purpose?: string }[];
  };
  expect(manifest.display, 'La web se instala a pantalla completa').toBe('standalone');
  const iconos = (manifest.icons ?? []).map((icono) => icono.src);
  expect(iconos, 'El manifest apunta a los iconos públicos').toEqual(expect.arrayContaining([
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/apple-touch-icon.png',
  ]));
  const maskable = (manifest.icons ?? []).find((icono) => icono.purpose === 'maskable');
  expect(maskable?.src, 'Hay un icono maskable para la app instalada').toBe('/icons/icon-maskable-512.png');
  expect(maskable?.sizes, 'El icono maskable mide 512').toBe('512x512');

  const textoManifest = await (await request.get('/manifest.webmanifest')).text();
  const textoWorker = await (await request.get('/sw.js')).text();
  expect(textoWorker, 'El service worker escucha el push').toContain("addEventListener('push'");
  expect(textoWorker, 'La notificación guarda la URL del payload').toContain('data: { url }');
  expect(textoWorker, 'El service worker abre la ruta al pulsar').toContain("addEventListener('notificationclick'");
  expect(textoWorker, 'Busca ventanas aunque no las controle el worker').toContain("includeUncontrolled: true");
  expect(textoWorker, 'Navega la ventana existente').toContain('.navigate(destino)');
  expect(textoWorker, 'Si no hay ventana, abre una').toContain('openWindow(destino)');
  expect(textoWorker, 'Si el aviso no trae ruta, abre el próximo partido').toContain('/proximoPartido');
  expect(textoWorker, 'El clic deja log con la URL').toContain("console.info('[push] notificationclick', destino)");
  expect(textoWorker, 'Una PWA ya abierta refresca el perfil al pulsar').toContain("postMessage({ type: 'litoral-refrescar-perfil' })");
  expect(`${textoManifest}\n${textoWorker}`, 'Esos ficheros no llevan claves').not.toMatch(/VAPID_|PRIVATE KEY/);
});

test('el aviso lleva un badge monocromo que existe', async ({ request }) => {
  const suscripcion: SuscripcionDestino = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/comprobacion-badge',
    p256dh: 'clave-publica',
    auth: 'clave-auth',
    jugadorId: 7,
    userId: 'cuenta-de-prueba',
    esAdmin: false,
  };
  const capturar = async (mensaje: { title: string; body: string; url: string; icon?: string; badge?: string }) => {
    let cuerpo = '';
    await entregarNotificaciones(
      {
        setVapidDetails() {},
        async sendNotification(_subscription, payload) {
          cuerpo = payload;
          return { statusCode: 201 };
        },
      },
      { publicKey: 'publica', privateKey: 'privada', subject: 'mailto:notificaciones@example.com' },
      [suscripcion],
      mensaje,
      async () => {},
      { info() {}, error() {} },
    );
    return JSON.parse(cuerpo) as { icon?: string; badge?: string; title?: string };
  };

  let badge = '';
  await test.step('el partido y la prueba envían badge, y el service worker lo usa si viene', async () => {
    const dePartido = await capturar({
      title: 'Nuevo partido',
      body: 'Hay partido',
      url: '/proximoPartido',
    });
    const dePrueba = await capturar(mensajeNotificacionPrueba());
    expect(dePartido.badge, 'El aviso de partido lleva badge').toBeTruthy();
    expect(dePrueba.badge, 'La notificación de prueba lleva el mismo badge').toBe(dePartido.badge);
    expect(dePartido.icon, 'El icono desplegado sigue siendo el de la app').toBe('/icons/icon-192.png');
    expect(dePartido.badge, 'El badge no es el icono a color').not.toBe(dePartido.icon);
    const propio = await capturar({
      title: 'Aviso',
      body: 'Con iconos propios',
      url: '/proximoPartido',
      icon: '/icons/icon-512.png',
      badge: '/icons/badge-72.png',
    });
    expect(propio.icon, 'Si el mensaje trae icono, el payload lo conserva').toBe('/icons/icon-512.png');
    expect(propio.badge, 'Si el mensaje trae badge, el payload lo conserva').toBe('/icons/badge-72.png');
    const ajeno = await capturar({
      title: 'Aviso',
      body: 'Ruta rechazada',
      url: '/proximoPartido',
      badge: 'https://example.test/badge.png',
    });
    expect(ajeno.badge, 'Un badge que no es ruta propia vuelve al de siempre').toBe(dePartido.badge);

    const textoWorker = await (await request.get('/sw.js')).text();
    const defecto = textoWorker.match(/const BADGE_DEFECTO = '([^']+)'/);
    expect(defecto?.[1], 'El service worker declara el mismo badge').toBe(dePartido.badge);
    expect(textoWorker, 'Sin badge en el payload se usa el de siempre').toContain(
      'recursoDelPayload(data.badge, BADGE_DEFECTO)',
    );
    expect(textoWorker, 'Sin icono en el payload se usa el de la app').toContain(
      'recursoDelPayload(data.icon, ICONO_DEFECTO)',
    );
    badge = dePartido.badge ?? '';
  });

  await test.step('ese badge responde como PNG con alfa y no es un cuadrado opaco', async () => {
    const response = await request.get(badge);
    expect(response.status(), 'El badge responde').toBe(200);
    const type = response.headers()['content-type'] ?? '';
    expect(type, 'El badge es image/png').toMatch(/^image\/png\b/);
    const png = pngRgba(Buffer.from(await response.body()));
    expect(png.width, 'El badge mide 96 px de ancho').toBe(96);
    expect(png.height, 'El badge mide 96 px de alto').toBe(96);
    expect(png.colorType, 'El PNG tiene canal alfa').toBe(6);
    expect(png.pixels[3], 'La esquina es transparente').toBe(0);
    const centro = (48 * 96 + 48) * 4;
    expect(png.pixels[centro + 3], 'El centro es opaco').toBe(255);
    expect(
      [png.pixels[centro], png.pixels[centro + 1], png.pixels[centro + 2]],
      'La silueta es blanca',
    ).toEqual([255, 255, 255]);
    let transparentes = 0;
    let conColor = 0;
    for (let i = 0; i < png.width * png.height; i++) {
      const alfa = png.pixels[i * 4 + 3];
      if (alfa === 0) transparentes += 1;
      else if (png.pixels[i * 4] !== 255 || png.pixels[i * 4 + 1] !== 255 || png.pixels[i * 4 + 2] !== 255) {
        conColor += 1;
      }
    }
    expect(transparentes, 'Hay fondo transparente').toBeGreaterThan(0);
    expect(conColor, 'No hay píxeles de color: Chrome solo usa el alfa').toBe(0);
  });
});

test('la app instalada se llama Futbolegas', async ({ request }) => {
  await test.step('Android usa Futbolegas bajo el icono y en la bienvenida', async () => {
    const response = await request.get('/manifest.webmanifest');
    expect(response.status(), 'El manifest responde').toBe(200);
    const manifest = await response.json() as { name?: string; short_name?: string };
    expect(manifest.short_name, 'El nombre bajo el icono es Futbolegas').toBe(NOMBRE_APP_INSTALADA);
    expect(manifest.name, 'La pantalla de bienvenida usa el nombre largo').toBe('Futbolegas');
  });

  await test.step('el iPhone usa ese título al añadir la web a inicio', async () => {
    const html = await (await request.get('/login')).text();
    expect(html, 'La página sigue titulándose Futbolegas').toContain('<title>Futbolegas</title>');
    expect(html, 'iOS lee apple-mobile-web-app-title').toContain('apple-mobile-web-app-title');
    expect(html, 'Ese título es Futbolegas').toContain(`content="${NOMBRE_APP_INSTALADA}"`);
    expect(html, 'application-name repite el nombre de la app').toContain('name="application-name"');
  });
});

test('en el iPhone sin instalar se explica cómo añadir la web, con el icono de Compartir', async ({ page }) => {
  const header = await entrarJugador(page);

  await test.step('la fila cabe en el dedo y marca el estado', async () => {
    await header.abrirMenu();
    await expect(header.estadoNotificaciones, 'En este navegador aún están desactivadas').toHaveText('Desactivadas');
    const fila = await header.menuNotificaciones.boundingBox();
    expect(fila, 'La fila tiene caja').not.toBeNull();
    expect(fila!.height, 'La fila mide al menos 48 px').toBeGreaterThanOrEqual(47.5);
    await page.keyboard.press('Escape');
  });

  await test.step('el panel muestra Safari, Chrome y el icono de Compartir', async () => {
    await abrirPanel(header);
    await expect(header.panelNotificaciones, 'El caso es instalar en el iPhone').toHaveAttribute('data-caso', 'ios-instalar');
    await expect(header.instruccionesIosSafari, 'Safari explica Añadir a pantalla de inicio').toContainText('Añadir a pantalla de inicio');
    await expect(header.instruccionesIosOtros, 'También se explica Chrome y el resto de navegadores de iOS').toContainText('Chrome');
    await expect(header.instruccionesIosOtros, 'Menciona iOS 16.4').toContainText('16.4');
    await expect(header.iconoCompartir, 'El icono de Compartir está dibujado en las dos instrucciones').toHaveCount(2);
    await expect(header.buttonActivarNotificaciones, 'No se pide activar hasta abrir la web desde el icono').toHaveCount(0);
  });
});

test.describe('navegador que puede activar push', () => {
  test.use({ userAgent: CHROME_ANDROID });

  test('el permiso nativo solo se pide al pulsar Activar', async ({ page }) => {
    const endpoint = endpointDePrueba();
    await emularPush(page, { permiso: 'default', suscrito: false, endpoint });
    await page.route('**/api/push/vapid-public-key', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ configured: true, publicKey: 'B'.repeat(80) }),
      });
    });

    try {
      const header = await entrarJugador(page);
      await abrirPanel(header);
      await expect(header.panelNotificaciones, 'En Android con push el caso es activar').toHaveAttribute('data-caso', 'activar');
      expect(await peticionesDePermiso(page), 'Abrir el panel no pide el permiso').toBe(0);

      const alta = page.waitForRequest((request) => (
        request.url().includes('/api/push/subscriptions') && request.method() === 'POST'
      ));
      await header.buttonActivarNotificaciones.click();
      expect(await peticionesDePermiso(page), 'Activar pide el permiso una vez').toBe(1);
      const peticion = await alta;
      const cuerpo = peticion.postDataJSON() as { endpoint?: string; keys?: { p256dh?: string } };
      expect(cuerpo.endpoint, 'Se guarda el endpoint de este navegador').toBe(endpoint);
      expect(cuerpo.keys?.p256dh, 'Se guarda la clave de cifrado').toBeTruthy();
      await expect(header.panelNotificaciones, 'El panel pasa a activadas').toHaveAttribute('data-caso', 'activado');
    } finally {
      await page.request.delete('/api/push/subscriptions', { data: { endpoint } }).catch(() => undefined);
    }
  });

  test('con el permiso denegado se explica cómo reactivarlo y no hay botón Activar', async ({ page }) => {
    await emularPush(page, {
      permiso: 'denied',
      suscrito: false,
      endpoint: endpointDePrueba(),
    });
    const header = await entrarJugador(page);
    await abrirPanel(header);
    await expect(header.panelNotificaciones, 'El caso es permiso denegado').toHaveAttribute('data-caso', 'permiso-denegado');
    await expect(header.instruccionesPermisoDenegado, 'Explica los ajustes').toContainText('ajustes');
    await expect(header.buttonActivarNotificaciones, 'No se puede volver a pedir el permiso').toHaveCount(0);
    expect(await peticionesDePermiso(page), 'No se llama a requestPermission').toBe(0);
  });

  test('desactivar borra la suscripción de este navegador', async ({ page }) => {
    const endpoint = endpointDePrueba();
    await emularPush(page, { permiso: 'granted', suscrito: true, endpoint });
    const header = await entrarJugador(page);

    await test.step('el alta deja la suscripción del navegador', async () => {
      const alta = await page.request.post('/api/push/subscriptions', {
        data: {
          endpoint,
          keys: { p256dh: 'clavep256depurueba', auth: 'claveauthdeprueba' },
        },
      });
      expect(alta.status(), 'La suscripción de prueba se guarda').toBe(201);
    });

    try {
      await test.step('el menú las da por activadas y Desactivar las quita', async () => {
        await header.abrirMenu();
        await expect(header.estadoNotificaciones, 'Hay una suscripción en este navegador').toHaveText('Activadas');
        await header.menuNotificaciones.click();
        await expect(header.panelNotificaciones, 'El panel ofrece desactivar').toHaveAttribute('data-caso', 'activado');
        const baja = page.waitForRequest((request) => (
          request.url().includes('/api/push/subscriptions') && request.method() === 'DELETE'
        ));
        await header.buttonDesactivarNotificaciones.click();
        const peticion = await baja;
        expect(peticion.postDataJSON(), 'Se borra el endpoint de este navegador').toEqual({ endpoint });
        await expect(header.panelNotificaciones, 'Dejan de figurar como activadas').not.toHaveAttribute('data-caso', 'activado');
        await page.keyboard.press('Escape');
        await header.abrirMenu();
        await expect(header.estadoNotificaciones, 'El menú pasa a desactivadas').toHaveText('Desactivadas');
      });
    } finally {
      await page.request.delete('/api/push/subscriptions', { data: { endpoint } }).catch(() => undefined);
    }
  });

  test('la prueba se envía desde el panel y el límite se explica ahí', async ({ page }) => {
    let llamadas = 0;
    await emularPush(page, {
      permiso: 'granted',
      suscrito: true,
      endpoint: endpointDePrueba(),
    });
    await page.route('**/api/push/test', async (route) => {
      llamadas += 1;
      if (llamadas === 1) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, enviados: 1 }),
        });
        return;
      }
      await route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Espera 30 s antes de enviar otra prueba' }),
      });
    });

    const header = await entrarJugador(page);
    await header.abrirMenu();
    await expect(header.estadoNotificaciones, 'Están activadas').toHaveText('Activadas');
    await header.menuNotificaciones.click();
    await expect(header.panelNotificaciones, 'El panel está en activadas').toHaveAttribute('data-caso', 'activado');
    await expect(header.buttonNotificacionPrueba, 'El botón de prueba está debajo de desactivar').toBeVisible();
    const caja = await header.buttonNotificacionPrueba.boundingBox();
    expect(caja!.height, 'El botón mide al menos 48 px').toBeGreaterThanOrEqual(47.5);

    await header.buttonNotificacionPrueba.click();
    await expect(header.notaNotificacionPrueba, 'Tras enviarla explica los ajustes del sistema').toContainText('ajustes del móvil o del ordenador');
    await expect(header.errorNotificacionPrueba, 'Un envío correcto no muestra error').toHaveCount(0);

    await header.buttonNotificacionPrueba.click();
    await expect(header.errorNotificacionPrueba, 'El límite se explica en el panel').toContainText('30 s');
    expect(llamadas, 'Las dos pulsaciones llamaron al servidor').toBe(2);
  });

  test('sin clave pública el panel lo dice y no pide permiso', async ({ page }) => {
    await emularPush(page, {
      permiso: 'default',
      suscrito: false,
      endpoint: endpointDePrueba(),
    });
    const header = await entrarJugador(page);
    const sonda = await page.request.get('/api/push/vapid-public-key');
    test.skip(sonda.status() === 200, 'Hay VAPID_PUBLIC_KEY en este entorno; el aviso de no configurada no aplica');
    await abrirPanel(header);
    await expect(header.panelNotificaciones, 'Sin clave el caso es no configurada').toHaveAttribute('data-caso', 'sin-configurar');
    await expect(header.notificacionesSinConfigurar, 'Se explica que no están disponibles').toContainText('no están disponibles');
    await expect(header.buttonActivarNotificaciones, 'No hay botón que dispare el permiso').toHaveCount(0);
    expect(await peticionesDePermiso(page), 'No se pide el permiso').toBe(0);
  });
});

test.describe('navegador integrado', () => {
  test.use({ userAgent: WHATSAPP_IOS });

  test('pide abrir la web en Safari o Chrome', async ({ page }) => {
    const header = await entrarJugador(page);
    await abrirPanel(header);
    await expect(header.panelNotificaciones, 'El caso es el navegador integrado').toHaveAttribute('data-caso', 'navegador-integrado');
    await expect(header.instruccionesNavegadorIntegrado, 'Indica Safari o Chrome').toContainText('Safari');
    await expect(header.instruccionesNavegadorIntegrado, 'También nombra Chrome').toContainText('Chrome');
    await expect(header.buttonActivarNotificaciones, 'No se puede activar dentro de la otra aplicación').toHaveCount(0);
  });
});

test('instalada en la pantalla de inicio ya no muestra las instrucciones de iOS', async ({ page }) => {
  await emularPantalla(page, true);
  await emularPush(page, {
    permiso: 'default',
    suscrito: false,
    endpoint: endpointDePrueba(),
  });
  await page.route('**/api/push/vapid-public-key', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ configured: true, publicKey: 'B'.repeat(80) }),
    });
  });
  const header = await entrarJugador(page);
  await abrirPanel(header);
  await expect(header.panelNotificaciones, 'En modo standalone se puede activar').toHaveAttribute('data-caso', 'activar');
  await expect(header.instruccionesIosSafari, 'Ya no piden añadirla a la pantalla de inicio').toHaveCount(0);
  expect(await peticionesDePermiso(page), 'Ver el botón no pide el permiso').toBe(0);
});

test('el aviso de inicio sale tras el primer partido y se puede cerrar', async ({ page }) => {
  let conPartido = false;
  // page.route tiene que ver el fetch de alineaciones. Si sw.js controlara
  // la página, se lo quedaría. El bloqueo global ya lo impide; este mock
  // cubre el mismo hueco en este documento.
  await page.addInitScript(() => {
    const registrar = () => Promise.reject(new Error('sin service worker en este test'));
    Object.defineProperty(ServiceWorkerContainer.prototype, 'register', {
      configurable: true,
      value: registrar,
    });
  });
  await page.route(
    (url) => /\/api\/jugadores\/[^/]+\/alineaciones$/.test(url.pathname),
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: conPartido ? [{ id: 1 }] : [] }),
      });
    },
  );

  const home = new HomePage(page);
  await entrarJugador(page);

  await test.step('sin partidos apuntados no aparece', async () => {
    await irA(page, '/');
    await home.header.waitForCuenta();
    await expect(home.avisoNotificacionesListo, 'La comprobación termina').toHaveAttribute('data-listo', 'true', { timeout: 30000 });
    await expect(home.avisoNotificaciones, 'No hay aviso antes del primer partido').toHaveCount(0);
  });

  await test.step('con un partido se puede cerrar y no vuelve', async () => {
    conPartido = true;
    await irA(page, '/');
    await home.header.waitForCuenta();
    await expect(home.avisoNotificaciones, 'Tras apuntarse aparece el aviso').toBeVisible();
    await home.avisoNotificacionesCerrar.click();
    await expect(home.avisoNotificaciones, 'Cerrar lo quita').toHaveCount(0);
    await irA(page, '/');
    await home.header.waitForCuenta();
    await expect(home.avisoNotificacionesListo, 'Se recuerda el cierre').toHaveAttribute('data-listo', 'true', { timeout: 30000 });
    await expect(home.avisoNotificaciones, 'No vuelve a salir').toHaveCount(0);
  });

  await test.step('Activar abre el panel y no pide el permiso del sistema', async () => {
    await page.evaluate(() => window.localStorage.removeItem('litoral.avisoNotificaciones.cerrado'));
    await irA(page, '/');
    await home.header.waitForCuenta();
    await expect(home.avisoNotificacionesActivar, 'El aviso vuelve si no se había cerrado').toBeVisible();
    await home.avisoNotificacionesActivar.click();
    await expect(home.header.panelNotificaciones, 'Activar abre el panel').toBeVisible();
    await expect(home.header.panelNotificaciones, 'En el iPhone de las pruebas sigue siendo instalar').toHaveAttribute('data-caso', 'ios-instalar');
    await expect(home.header.buttonActivarNotificaciones, 'El permiso no se pide desde el aviso').toHaveCount(0);
  });
});

test('la API guarda y borra solo las suscripciones de quien está dentro', async ({ page, browser, request }) => {
  test.setTimeout(120000);
  const endpointPropio = endpointDePrueba();
  const endpointAjeno = endpointDePrueba();
  // Esta cuenta no administra ningún grupo: is_admin() es false y la RLS
  // impide marcar es_admin.
  const jugadorNormal = cuentaJugadorSinAdmin();
  await entrarJugador(page, jugadorNormal.email, jugadorNormal.password);

  const anonimo = await request.post('/api/push/subscriptions', {
    data: { endpoint: endpointPropio, keys: { p256dh: 'clavep256depurueba', auth: 'claveauthdeprueba' } },
  });
  expect(anonimo.status(), 'Sin sesión no se puede suscribir').toBe(401);

  const invalida = await page.request.post('/api/push/subscriptions', { data: { endpoint: 'notaurl' } });
  expect(invalida.status(), 'Un endpoint mal formado responde 400').toBe(400);

  try {
    const alta = await page.request.post('/api/push/subscriptions', {
      data: { endpoint: endpointPropio, keys: { p256dh: 'clavep256depurueba', auth: 'claveauthdeprueba' } },
    });
    expect(alta.status(), 'El jugador guarda su suscripción').toBe(201);

    const lista = await page.request.get('/api/push/subscriptions');
    const cuerpo = await lista.json() as { suscripciones?: { endpoint: string }[] };
    expect(lista.ok(), 'Puede leer las suyas').toBeTruthy();
    expect(
      (cuerpo.suscripciones ?? []).map((fila) => fila.endpoint),
      'La lista incluye el endpoint que acaba de guardar',
    ).toContain(endpointPropio);

    const repetida = await page.request.post('/api/push/subscriptions', {
      data: { endpoint: endpointPropio, keys: { p256dh: 'otraclavep256pura', auth: 'otraclaveauthpura' } },
    });
    expect(repetida.ok(), 'Volver a guardar el mismo endpoint actualiza el suyo').toBeTruthy();

    const perfil = await page.request.get('/api/perfil');
    const perfilJson = await perfil.json() as { data?: { id?: number } };
    expect(perfil.ok(), 'El perfil de la sesión responde').toBeTruthy();
    const propioId = perfilJson.data?.id;
    expect(typeof propioId, 'El jugador tiene id').toBe('number');

    const ajenos = await adminRest(
      '/rest/v1/jugadores?select=id&user_id=not.is.null&order=id.asc&limit=2',
    );
    const filasAjenas = (await ajenos.json() as { id: number }[]).filter((fila) => fila.id !== propioId);
    expect(ajenos.ok, 'Se localizan los jugadores de prueba vinculados').toBeTruthy();
    expect(filasAjenas.length, 'Hay otro jugador vinculado').toBeGreaterThan(0);

    const cookies = await page.context().cookies();
    const trozos = cookies
      .filter((cookie) => cookie.name.includes('-auth-token'))
      .sort((a, b) => a.name.localeCompare(b.name));
    const crudo = trozos.map((cookie) => cookie.value).join('');
    const sesion = JSON.parse(Buffer.from(crudo.startsWith('base64-') ? crudo.slice('base64-'.length) : crudo, 'base64url').toString('utf8')) as {
      access_token?: string;
      user?: { id?: string };
    };
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const cruce = await fetch(`${supabaseUrl}/rest/v1/push_subscriptions`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${sesion.access_token}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        user_id: sesion.user?.id,
        jugador_id: filasAjenas[0].id,
        endpoint: endpointDePrueba(),
        p256dh: 'clavep256depurueba',
        auth: 'claveauthdeprueba',
        es_admin: false,
      }),
    });
    expect(cruce.ok, 'No puede guardar una suscripción a nombre de otro jugador').toBeFalsy();

    const comoAdmin = await fetch(`${supabaseUrl}/rest/v1/push_subscriptions`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${sesion.access_token}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        user_id: sesion.user?.id,
        jugador_id: propioId,
        endpoint: endpointDePrueba(),
        p256dh: 'clavep256depurueba',
        auth: 'claveauthdeprueba',
        es_admin: true,
      }),
    });
    expect(comoAdmin.ok, 'Un jugador no puede marcarse como admin').toBeFalsy();

    const qaUser = process.env.QA_BASIC_AUTH_USER;
    const qaPassword = process.env.QA_BASIC_AUTH_PASSWORD;
    const contextoAjeno = await browser.newContext({
      baseURL: process.env.BASE_URL,
      // newContext no hereda el use del config. Sin el bloqueo, sw.js
      // controla esta página y en QA el acceso del otro jugador no hidrata.
      serviceWorkers: 'block',
      ...(qaUser && qaPassword
        ? {
          httpCredentials: {
            username: qaUser,
            password: qaPassword,
            origin: 'https://qa.example.com',
          },
        }
        : {}),
    });
    const paginaAjena = await contextoAjeno.newPage();
    await entrarJugador(paginaAjena, otraCuenta.email, otraCuenta.password);
    const altaAjena = await paginaAjena.request.post('/api/push/subscriptions', {
      data: { endpoint: endpointAjeno, keys: { p256dh: 'clavep256depurueba', auth: 'claveauthdeprueba' } },
    });
    expect(altaAjena.status(), 'El otro jugador guarda la suya').toBe(201);

    const robo = await paginaAjena.request.post('/api/push/subscriptions', {
      data: { endpoint: endpointPropio, keys: { p256dh: 'clavep256depurueba', auth: 'claveauthdeprueba' } },
    });
    expect(robo.status(), 'No puede reutilizar el endpoint de otra cuenta').toBe(409);

    const borradoAjeno = await paginaAjena.request.delete('/api/push/subscriptions', { data: { endpoint: endpointPropio } });
    expect(borradoAjeno.status(), 'Borrar un endpoint que no es suyo no falla en voz alta').toBe(204);
    const sigue = await page.request.get('/api/push/subscriptions');
    const sigueCuerpo = await sigue.json() as { suscripciones?: { endpoint: string }[] };
    expect(
      (sigueCuerpo.suscripciones ?? []).map((fila) => fila.endpoint),
      'La suscripción del primero sigue en su sitio',
    ).toContain(endpointPropio);

    await paginaAjena.request.delete('/api/push/subscriptions', { data: { endpoint: endpointAjeno } });
    await contextoAjeno.close();
  } finally {
    await page.request.delete('/api/push/subscriptions', { data: { endpoint: endpointPropio } }).catch(() => undefined);
  }
});

test('la prueba exige sesión y una suscripción propia', async ({ page, request }) => {
  test.setTimeout(90000);

  await test.step('sin sesión no se envía', async () => {
    const anonimo = await request.post('/api/push/test');
    expect(anonimo.status(), 'Sin sesión no se envía la prueba').toBe(401);
  });

  await entrarJugador(page);

  await test.step('sin suscripción no hay prueba', async () => {
    const lista = await page.request.get('/api/push/subscriptions');
    const actuales = await lista.json() as { suscripciones?: { endpoint: string }[] };
    for (const fila of actuales.suscripciones ?? []) {
      const borrado = await page.request.delete('/api/push/subscriptions', { data: { endpoint: fila.endpoint } });
      expect(borrado.status(), 'Se puede borrar la suscripción de esta cuenta').toBe(204);
    }
    const sinSuscripcion = await page.request.post('/api/push/test');
    expect(sinSuscripcion.status(), 'Sin suscripción no hay prueba').toBe(404);
  });

  await test.step('no se guarda un endpoint que no es un servicio de push', async () => {
    const claves = { p256dh: 'clavep256depurueba', auth: 'claveauthdeprueba' };
    const casos = [
      `https://127.0.0.1/push/${crypto.randomUUID()}`,
      `http://updates.push.services.mozilla.com/wpush/v2/${crypto.randomUUID()}`,
      `https://ejemplo.invalid/push/${crypto.randomUUID()}`,
    ];
    for (const endpoint of casos) {
      const alta = await page.request.post('/api/push/subscriptions', { data: { endpoint, keys: claves } });
      const cuerpo = await alta.json() as { error?: string };
      expect(alta.status(), 'Un endpoint que no es un servicio de push responde 400').toBe(400);
      expect(cuerpo.error, 'El rechazo explica que el endpoint no está permitido').toBe(MENSAJE_ENDPOINT_NO_PERMITIDO);
    }
  });

  await test.step('el envío correcto usa un servicio mockeado y el siguiente es 429', async () => {
    reiniciarLimitePushPrueba();
    const userId = crypto.randomUUID();
    const endpoint = `https://fcm.googleapis.com/wp/${crypto.randomUUID()}`;
    const local = `https://127.0.0.1/push/${crypto.randomUUID()}`;
    const llamadas: string[] = [];
    const logs: string[] = [];
    const resultado = await entregarNotificaciones(
      {
        setVapidDetails() {},
        async sendNotification(subscription) {
          llamadas.push(subscription.endpoint);
          return { statusCode: 201 };
        },
      },
      { publicKey: 'publica', privateKey: 'privada', subject: 'mailto:notificaciones@example.com' },
      [sub({ endpoint, userId }), sub({ endpoint: local, userId })],
      mensajeNotificacionPrueba(),
      async () => {},
      {
        info: (mensaje) => logs.push(mensaje),
        error: (mensaje) => logs.push(mensaje),
      },
    );
    expect(resultado.enviados, 'El mock entrega la prueba del endpoint permitido').toBe(1);
    expect(resultado.fallos, 'Omitir un endpoint no cuenta como fallo de envío').toBe(0);
    expect(llamadas, 'sendNotification no recibe el endpoint local').toEqual([endpoint]);
    expect(logs.join('\n'), 'El endpoint no permitido queda registrado').toContain('no permitido');
    expect(logs.join('\n'), 'El registro no lleva el endpoint local entero').not.toContain(local);

    const ahora = Date.now();
    expect(puedeEnviarPrueba(userId, ahora).ok, 'El primer envío cabe').toBeTruthy();
    marcarEnvioPrueba(userId, ahora);
    const rechazo = rechazoDePrueba(puedeEnviarPrueba(userId, ahora + 1_000));
    expect(rechazo?.status, 'La siguiente al momento está limitada').toBe(429);
    expect(rechazo?.error, 'El 429 explica la espera').toContain('Espera');
    const fuente = readFileSync('src/app/api/push/test/route.ts', 'utf8');
    expect(fuente, 'La ruta de prueba responde con ese 429').toContain('status: rechazo.status');
  });
});

test('el alta de push respeta is_admin aunque el grupo activo no sea el que administra', async ({ page, browser }) => {
  test.setTimeout(120000);
  const principal = cuentaJugadorPrincipal();
  const normal = cuentaJugadorSinAdmin();
  const endpointAdmin = endpointDePrueba();
  const endpointNormal = endpointDePrueba();

  await entrarJugador(page, principal.email, principal.password);

  try {
    await test.step('con el grupo activo donde solo juega, el alta responde 201', async () => {
      const gruposRes = await page.request.get('/api/grupos');
      expect(gruposRes.ok(), 'El listado de grupos responde').toBeTruthy();
      const grupos = ((await gruposRes.json()) as { data?: { slug: string; rol: string | null }[] }).data ?? [];
      const grupoAdmin = grupos.find((grupo) => grupo.rol === 'admin');
      const grupoJugador = grupos.find((grupo) => grupo.rol === 'jugador');
      expect(grupoAdmin, 'La cuenta administra al menos un grupo').toBeTruthy();
      expect(grupoJugador, 'La misma cuenta juega en otro grupo sin administrarlo').toBeTruthy();

      const activo = await page.request.post('/api/grupos/activo', { data: { slug: grupoJugador!.slug } });
      expect(activo.ok(), 'Se puede dejar activo el grupo donde es jugador').toBeTruthy();

      const alta = await page.request.post('/api/push/subscriptions', {
        data: { endpoint: endpointAdmin, keys: { p256dh: 'clavep256depurueba', auth: 'claveauthdeprueba' } },
      });
      expect(alta.status(), 'El alta no choca con la RLS cuando is_admin() es true').toBe(201);
      const cuerpo = await alta.json() as { ok?: boolean };
      expect(cuerpo.ok, 'El alta confirma que quedó guardada').toBe(true);

      const lista = await page.request.get('/api/push/subscriptions');
      const listaCuerpo = await lista.json() as { suscripciones?: { endpoint: string }[] };
      expect(lista.ok(), 'Puede leer las suscripciones de la cuenta').toBeTruthy();
      expect(
        (listaCuerpo.suscripciones ?? []).map((fila) => fila.endpoint),
        'La lista incluye el endpoint recién guardado',
      ).toContain(endpointAdmin);
    });
  } finally {
    await page.request.delete('/api/push/subscriptions', { data: { endpoint: endpointAdmin } }).catch(() => undefined);
  }

  const qaUser = process.env.QA_BASIC_AUTH_USER;
  const qaPassword = process.env.QA_BASIC_AUTH_PASSWORD;
  const contextoNormal = await browser.newContext({
    baseURL: process.env.BASE_URL,
    serviceWorkers: 'block',
    ...(qaUser && qaPassword
      ? {
        httpCredentials: {
          username: qaUser,
          password: qaPassword,
          origin: 'https://qa.example.com',
        },
      }
      : {}),
  });
  const paginaNormal = await contextoNormal.newPage();
  try {
    await entrarJugador(paginaNormal, normal.email, normal.password);

    await test.step('un jugador normal guarda la suya y no puede marcarse admin', async () => {
      const alta = await paginaNormal.request.post('/api/push/subscriptions', {
        data: { endpoint: endpointNormal, keys: { p256dh: 'clavep256depurueba', auth: 'claveauthdeprueba' } },
      });
      expect(alta.status(), 'Un jugador sin rol de admin también puede suscribirse').toBe(201);

      const perfil = await paginaNormal.request.get('/api/perfil');
      const perfilJson = await perfil.json() as { data?: { id?: number } };
      expect(perfil.ok(), 'El perfil del jugador normal responde').toBeTruthy();
      const propioId = perfilJson.data?.id;
      expect(typeof propioId, 'El jugador normal tiene id').toBe('number');

      const cookies = await paginaNormal.context().cookies();
      const trozos = cookies
        .filter((cookie) => cookie.name.includes('-auth-token'))
        .sort((a, b) => a.name.localeCompare(b.name));
      const crudo = trozos.map((cookie) => cookie.value).join('');
      const sesion = JSON.parse(Buffer.from(crudo.startsWith('base64-') ? crudo.slice('base64-'.length) : crudo, 'base64url').toString('utf8')) as {
        access_token?: string;
        user?: { id?: string };
      };
      const comoAdmin = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/push_subscriptions`, {
        method: 'POST',
        headers: {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          Authorization: `Bearer ${sesion.access_token}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          user_id: sesion.user?.id,
          jugador_id: propioId,
          endpoint: endpointDePrueba(),
          p256dh: 'clavep256depurueba',
          auth: 'claveauthdeprueba',
          es_admin: true,
        }),
      });
      expect(comoAdmin.ok, 'Un jugador normal no puede marcarse como admin').toBeFalsy();
    });
  } finally {
    await paginaNormal.request.delete('/api/push/subscriptions', { data: { endpoint: endpointNormal } }).catch(() => undefined);
    await contextoNormal.close();
  }
});

test('un admin también tiene la fila de notificaciones', async ({ page }) => {
  const admin = new AdministracionPage(page);
  const header = new HeaderPage(page);
  await admin.goto();
  await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
  await page.waitForURL('**/administracion');
  await header.waitForCuenta();
  await header.abrirMenu();
  await expect(header.menuNotificaciones, 'El admin puede activarlas para las bajas').toBeVisible();
  await expect(header.estadoNotificaciones, 'Empiezan desactivadas').toHaveText('Desactivadas');
  const fila = await header.menuNotificaciones.boundingBox();
  expect(fila!.height, 'La fila del admin también mide al menos 48 px').toBeGreaterThanOrEqual(47.5);
});

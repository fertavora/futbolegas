import { deflateSync, crc32 } from 'node:zlib';
import { expect, test, type Locator, type Page, type Request, type Response } from '@playwright/test';
import { LOGO_AVATAR_FILENAME } from '@/lib/jugadorAvatar';
import { TAMANO_SUBIDA_MAX_BYTES } from '@/lib/avatarPerfil';
import { adminHeaders, adminRest } from './helpers/adminRest';
import { irA } from './helpers/irA';
import { aplicarSesion } from './helpers/sesionNavegador';
import { HeaderPage, JugadorDetallePage, PerfilPage } from './pageobjects';

const JPEG_MINIMO = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxMTEhUTExMWFRUXGBcYGBgYGBoYGBgYGBgYGBgYGBgYHSggGBolHRgYITEhJSkrLi4uFx8zODMtNygtLisBCgoKDg0OGxAQGy0lHyUtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAAgACAMBIgACEQEDEQH/xAAbAAABBQEBAAAAAAAAAAAAAAADAAIEBQYBB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGf/9k=',
  'base64',
);

type Pendiente = { userId: string | null; jugadorId: number | null };
const pendientes: Pendiente[] = [];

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

function registrar(): Pendiente {
  const item: Pendiente = { userId: null, jugadorId: null };
  pendientes.push(item);
  return item;
}

function pngDe(ancho: number, alto: number, rgb: [number, number, number]) {
  const chunk = (tipo: string, datos: Buffer) => {
    const nombre = Buffer.from(tipo);
    const largo = Buffer.alloc(4);
    largo.writeUInt32BE(datos.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([nombre, datos])) >>> 0);
    return Buffer.concat([largo, nombre, datos, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0);
  ihdr.writeUInt32BE(alto, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const fila = Buffer.alloc(1 + ancho * 3);
  for (let x = 0; x < ancho; x += 1) {
    fila[1 + x * 3] = rgb[0];
    fila[2 + x * 3] = rgb[1];
    fila[3 + x * 3] = rgb[2];
  }
  const filas: Buffer[] = [];
  for (let y = 0; y < alto; y += 1) filas.push(Buffer.from(fila));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(filas))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function srcDecodificado(src: string | null) {
  let valor = src ?? '';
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

async function srcDe(locator: Locator) {
  const atributo = srcDecodificado(await locator.getAttribute('src'));
  const actual = await locator.evaluate((img: HTMLImageElement) => img.currentSrc || '');
  return srcDecodificado(actual || atributo);
}

async function esperarSrc(locator: Locator, fragmento: string) {
  await expect.poll(async () => {
    const cargada = await locator.evaluate((img: HTMLImageElement) => (
      img.complete && img.naturalWidth > 0 ? (img.currentSrc || img.getAttribute('src') || '') : ''
    ));
    return srcDecodificado(cargada);
  }, { timeout: 15000 }).toContain(fragmento);
  return srcDe(locator);
}

async function altaCuenta(email: string, password: string) {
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
  return id as string;
}

async function altaFicha(nombre: string) {
  const response = await adminRest('/rest/v1/jugadores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      nombre,
      dorsal: 20000 + Math.floor(Math.random() * 70000),
      posicion_principal: 'defensa',
      nivel: 'paquete',
    }),
  });
  if (!response.ok) throw new Error(`No se pudo crear la ficha (${response.status})`);
  const rows = await response.json() as { id: number }[];
  if (!rows[0]) throw new Error('La ficha no devolvió id');
  return rows[0].id;
}

async function vincular(id: number, userId: string) {
  const response = await adminRest(`/rest/v1/jugadores?id=eq.${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: userId }),
  });
  if (!response.ok) throw new Error(`No se pudo vincular la ficha (${response.status})`);
}

async function accessToken(email: string, password: string) {
  const response = await fetch(`${supabaseUrl()}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || typeof body.access_token !== 'string') {
    throw new Error(`No se pudo abrir la sesión de prueba (${response.status})`);
  }
  return body.access_token as string;
}

async function borrarCarpeta(jugadorId: number) {
  const headers = await adminHeaders({ 'Content-Type': 'application/json' });
  const listado = await fetch(`${supabaseUrl()}/storage/v1/object/list/avatares`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ prefix: `${jugadorId}/`, limit: 100, offset: 0 }),
  });
  if (listado.status === 404) return;
  if (!listado.ok) throw new Error(`No se pudo listar avatares (${listado.status})`);
  const archivos = await listado.json() as { name?: string; id?: string | null }[];
  const rutas = (Array.isArray(archivos) ? archivos : [])
    .filter((archivo) => archivo.id && archivo.name && !archivo.name.includes('..'))
    .map((archivo) => (
      archivo.name!.startsWith(`${jugadorId}/`) ? archivo.name! : `${jugadorId}/${archivo.name}`
    ));
  if (rutas.length === 0) return;
  const borrado = await fetch(`${supabaseUrl()}/storage/v1/object/avatares`, {
    method: 'DELETE',
    headers,
    body: JSON.stringify({ prefixes: rutas }),
  });
  if (!borrado.ok) throw new Error(`No se pudieron borrar los avatares de prueba (${borrado.status})`);
}

async function borrarCuenta(userId: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return;
  await fetch(`${supabaseUrl()}/auth/v1/admin/users/${userId}`, {
    method: 'DELETE',
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
}

async function subirAStorage(token: string, jugadorId: number, nombre: string) {
  return fetch(`${supabaseUrl()}/storage/v1/object/avatares/${jugadorId}/${nombre}`, {
    method: 'POST',
    headers: {
      apikey: anonKey(),
      Authorization: `Bearer ${token}`,
      'Content-Type': 'image/jpeg',
      'x-upsert': 'false',
    },
    body: JPEG_MINIMO,
  });
}

test.afterEach(async () => {
  const lote = pendientes.splice(0);
  const errores: string[] = [];
  for (const item of lote) {
    if (item.jugadorId != null) {
      try {
        await borrarCarpeta(item.jugadorId);
      } catch (error) {
        errores.push(error instanceof Error ? error.message : String(error));
      }
      const borrado = await adminRest(`/rest/v1/jugadores?id=eq.${item.jugadorId}`, { method: 'DELETE' });
      if (!borrado.ok && borrado.status !== 404) {
        errores.push(`No se pudo borrar la ficha ${item.jugadorId} (${borrado.status})`);
      }
    }
    if (item.userId) await borrarCuenta(item.userId);
  }
  if (errores.length > 0) throw new Error(errores.join('; '));
});

async function abreSelectorNativo(page: Page, disparador: Locator, perfil: PerfilPage) {
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 10000 });
  await disparador.click();
  const chooser = await chooserPromise;
  expect(chooser.isMultiple(), 'El selector admite un solo archivo').toBe(false);
  await chooser.setFiles({
    name: 'retrato.png',
    mimeType: 'image/png',
    buffer: pngDe(48, 48, [20, 120, 200]),
  });
  await expect(perfil.dialogoRecorte, 'El selector abre el recorte, sin menú').toBeVisible();
  await perfil.botonCancelarRecorte.click();
  await expect(perfil.dialogoRecorte, 'Cancelar cierra el recorte').toHaveCount(0);
}

test.describe('Foto de perfil', () => {
  test('la API rechaza sesión, ficha, tipo, tamaño, el PATCH y la carpeta ajena', async ({ page, request }) => {
    test.setTimeout(90000);
    const marca = Date.now();
    const password = 'password123';

    await test.step('sin sesión responde 401', async () => {
      const anonimo = await request.post('/api/perfil/avatar', {
        multipart: {
          file: { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: JPEG_MINIMO },
        },
      });
      expect(anonimo.status(), 'Sin sesión no se sube la foto').toBe(401);
      const borrado = await request.delete('/api/perfil/avatar');
      expect(borrado.status(), 'Sin sesión no se quita la foto').toBe(401);
    });

    const sinFicha = registrar();
    await test.step('una cuenta sin jugador responde 404', async () => {
      sinFicha.userId = await altaCuenta(`foto-sinficha-${marca}@litoralbeach.com`, password);
      await aplicarSesion(page, `foto-sinficha-${marca}@litoralbeach.com`, password);
      const subida = await page.request.post('/api/perfil/avatar', {
        multipart: {
          file: { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: JPEG_MINIMO },
        },
      });
      expect(subida.status(), 'Sin ficha no hay foto que cambiar').toBe(404);
    });

    const propio = registrar();
    const ajeno = registrar();
    const email = `foto-api-${marca}@litoralbeach.com`;
    const nombre = `Foto api ${marca}`;
    await test.step('rechaza tipo, tamaño y avatar_image en el PATCH', async () => {
      propio.userId = await altaCuenta(email, password);
      propio.jugadorId = await altaFicha(nombre);
      ajeno.jugadorId = await altaFicha(`Foto ajena ${marca}`);
      await vincular(propio.jugadorId, propio.userId);
      await aplicarSesion(page, email, password);

      const texto = await page.request.post('/api/perfil/avatar', {
        multipart: {
          file: { name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') },
        },
      });
      expect(texto.status(), 'Un archivo que no es imagen responde 400').toBe(400);

      const grande = await page.request.post('/api/perfil/avatar', {
        multipart: {
          file: {
            name: 'grande.jpg',
            mimeType: 'image/jpeg',
            buffer: Buffer.alloc(TAMANO_SUBIDA_MAX_BYTES + 1),
          },
        },
      });
      expect(grande.status(), 'Por encima de 2 MB responde 400').toBe(400);

      const parche = await page.request.patch('/api/perfil', {
        data: {
          nombre,
          posicion_principal: 'defensa',
          posicion_alternativa: null,
          avatar_image: `avatares/${propio.jugadorId}/1.webp`,
        },
      });
      expect(parche.status(), 'El perfil no acepta avatar_image').toBe(400);
      const ficha = await page.request.get('/api/perfil');
      expect(ficha.ok(), 'El perfil sigue respondiendo').toBeTruthy();
      const cuerpo = await ficha.json() as { data: { avatar_image: string; nombre: string } };
      expect(cuerpo.data.nombre, 'La ficha es la que creó el test').toBe(nombre);
      expect(cuerpo.data.avatar_image, 'La foto sigue siendo el logo').toBe(LOGO_AVATAR_FILENAME);
    });

    await test.step('puede subir a su carpeta y no a la de otro jugador', async () => {
      const token = await accessToken(email, password);
      const archivo = `${Date.now()}.jpg`;
      const suya = await subirAStorage(token, propio.jugadorId!, archivo);
      expect(suya.ok, 'La carpeta propia acepta el jpeg').toBeTruthy();
      const otra = await subirAStorage(token, ajeno.jugadorId!, archivo);
      expect(otra.ok, 'La carpeta de otro jugador rechaza la subida').toBeFalsy();
    });
  });

  test('sube una foto, se ve en el perfil y en el header, y al quitarla vuelve al logo', async ({ page }) => {
    test.setTimeout(180000);
    const marca = Date.now();
    const password = 'password123';
    const email = `foto-ui-${marca}@litoralbeach.com`;
    const nombre = `Foto ui ${marca}`;
    const cuenta = registrar();
    cuenta.userId = await altaCuenta(email, password);
    cuenta.jugadorId = await altaFicha(nombre);
    await vincular(cuenta.jugadorId, cuenta.userId);
    const id = cuenta.jugadorId;
    const perfil = new PerfilPage(page);
    const header = new HeaderPage(page);

    await test.step('el perfil muestra la foto y un único selector sin capture', async () => {
      await aplicarSesion(page, email, password);
      await irA(page, '/mi-perfil');
      await perfil.isReady();
      await header.waitForCuenta();
      await expect(perfil.nombre, 'El nombre es el de la ficha creada por el test').toHaveValue(nombre);
      await expect(perfil.foto, 'La foto grande está arriba').toBeVisible();
      await expect(perfil.botonFoto, 'La foto abre el selector').toHaveCount(1);
      await expect(perfil.botonCambiarFoto, 'El badge abre el selector').toHaveCount(1);
      await expect(perfil.inputFoto, 'Hay un solo selector de archivo').toHaveCount(1);
      await expect(perfil.inputFoto, 'Acepta imágenes').toHaveAttribute('accept', 'image/*');
      await expect(perfil.inputFoto, 'No fuerza la cámara').not.toHaveAttribute('capture');
      await expect(perfil.botonQuitarFoto, 'Sin foto propia no se ofrece quitarla').toHaveCount(0);
      await expect(page.getByText('Cambiar foto', { exact: true }), 'No queda el botón de texto Cambiar foto').toHaveCount(0);
      await expect(header.fotoCuenta, 'El header sigue en iniciales').toHaveCount(0);
      const estructura = await perfil.botonCambiarFoto.evaluate((badge) => {
        const marco = badge.parentElement;
        const foto = badge.previousElementSibling;
        if (!marco || !foto) return 'sin marco';
        if (marco.classList.contains('overflow-hidden')) return 'marco recorta';
        if (!marco.classList.contains('relative') || !marco.classList.contains('size-24')) return 'marco';
        if (!foto.classList.contains('size-full') || !foto.classList.contains('overflow-hidden') || !foto.classList.contains('rounded-full')) return 'foto';
        if (foto.contains(badge)) return 'dentro';
        return 'ok';
      });
      expect(estructura, 'El badge es hermano de la foto y el marco no lo recorta').toBe('ok');
      const tactil = await perfil.botonCambiarFoto.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const after = getComputedStyle(el, '::after');
        const top = Number.parseFloat(after.top);
        const right = Number.parseFloat(after.right);
        const bottom = Number.parseFloat(after.bottom);
        const left = Number.parseFloat(after.left);
        const x = Math.min(window.innerWidth - 1, rect.right + 2);
        const y = Math.min(window.innerHeight - 1, rect.bottom + 2);
        return {
          alto: rect.height - top - bottom,
          ancho: rect.width - left - right,
          acierta: document.elementFromPoint(x, y) === el,
        };
      });
      expect(tactil.alto, 'El badge mide al menos 44 px de alto táctil').toBeGreaterThanOrEqual(44);
      expect(tactil.ancho, 'El badge mide al menos 44 px de ancho táctil').toBeGreaterThanOrEqual(44);
      expect(tactil.acierta, 'El área ampliada del badge recibe el toque').toBe(true);
      await abreSelectorNativo(page, perfil.botonFoto, perfil);
      await abreSelectorNativo(page, perfil.botonCambiarFoto, perfil);
    });

    await test.step('recorta, guarda y el header se actualiza sin recargar', async () => {
      await perfil.inputFoto.setInputFiles({
        name: 'retrato.png',
        mimeType: 'image/png',
        buffer: pngDe(64, 64, [20, 120, 200]),
      });
      await expect(perfil.dialogoRecorte, 'Se abre el recorte').toBeVisible();
      await expect(perfil.zoomRecorte, 'Hay zoom').toBeVisible();
      await expect(perfil.botonUsarFoto, 'Usar foto espera al recorte').toBeEnabled();
      await perfil.botonUsarFoto.click();
      await expect(page.getByText('Foto actualizada'), 'Confirma que la foto se guardó').toBeVisible();
      await expect(perfil.dialogoRecorte, 'El recorte se cierra').toHaveCount(0);

      const srcPerfil = await esperarSrc(perfil.foto, `avatares/${id}/`);
      expect(srcPerfil, 'El archivo exportado es webp').toContain('.webp');

      await expect(header.fotoCuenta, 'El header muestra la foto nueva').toBeVisible();
      const srcHeader = await esperarSrc(header.fotoCuenta, `avatares/${id}/`);
      expect(srcHeader, 'El header usa la misma ruta de Storage').toContain(`avatares/${id}/`);
      await expect(perfil.botonQuitarFoto, 'Con foto propia se puede quitar').toBeVisible();
      const cajaAvatar = await perfil.botonFoto.boundingBox();
      const cajaQuitar = await perfil.botonQuitarFoto.boundingBox();
      const cajaNombre = await perfil.nombre.boundingBox();
      expect(cajaAvatar, 'El avatar tiene caja').not.toBeNull();
      expect(cajaQuitar, 'Quitar foto tiene caja').not.toBeNull();
      expect(cajaNombre, 'El nombre tiene caja').not.toBeNull();
      expect(cajaQuitar!.y, 'Quitar foto queda bajo el avatar').toBeGreaterThan(cajaAvatar!.y + cajaAvatar!.height - 1);
      expect(cajaNombre!.y, 'El nombre queda bajo Quitar foto').toBeGreaterThan(cajaQuitar!.y + cajaQuitar!.height - 1);
      const centroAvatar = cajaAvatar!.x + cajaAvatar!.width / 2;
      const centroQuitar = cajaQuitar!.x + cajaQuitar!.width / 2;
      expect(Math.abs(centroQuitar - centroAvatar), 'Quitar foto queda centrada bajo el avatar').toBeLessThan(12);
      const sitio = await perfil.botonQuitarFoto.evaluate((el) => ({
        fuera: el.closest('form') === null,
        tipo: el.getAttribute('type'),
      }));
      expect(sitio.fuera, 'Quitar foto está fuera del formulario').toBe(true);
      expect(sitio.tipo, 'Quitar foto no envía el formulario').toBe('button');
      await abreSelectorNativo(page, perfil.botonFoto, perfil);
      await abreSelectorNativo(page, perfil.botonCambiarFoto, perfil);

      const ficha = await page.request.get('/api/perfil');
      const cuerpo = await ficha.json() as { data: { avatar_image: string } };
      expect(cuerpo.data.avatar_image, 'La columna guarda la ruta del bucket').toContain(`avatares/${id}/`);
    });

    await test.step('la foto se mantiene al recargar y en la ficha pública', async () => {
      await page.reload();
      await perfil.isReady();
      const src = await esperarSrc(perfil.foto, `avatares/${id}/`);
      expect(src, 'Tras recargar sigue la foto subida').toContain(`avatares/${id}/`);

      const detalle = new JugadorDetallePage(page);
      await detalle.goto(id);
      await detalle.isReady();
      await expect(detalle.nombre, 'La ficha es la del jugador creado').toHaveText(nombre);
      const srcDetalle = await esperarSrc(detalle.avatar, `avatares/${id}/`);
      expect(srcDetalle, 'El detalle público muestra la foto subida').toContain(`avatares/${id}/`);
    });

    await test.step('si el archivo no existe, la imagen cae al logo sin repetir la petición', async () => {
      const marcaRota = `avatares/${id}/0.webp`;
      const parche = await adminRest(`/rest/v1/jugadores?id=eq.${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ avatar_image: marcaRota }),
      });
      expect(parche.ok, 'Se puede apuntar la ficha a un archivo que no existe').toBeTruthy();

      let fallos = 0;
      const esRota = (url: string) => srcDecodificado(url).includes(marcaRota);
      const alRespuesta = (response: Response) => {
        if (response.status() >= 400 && esRota(response.url())) fallos += 1;
      };
      // Chromium bloquea el JSON de un 404 de Storage (ORB) y no hay respuesta HTTP.
      const alFallo = (request: Request) => {
        if (esRota(request.url())) fallos += 1;
      };
      page.on('response', alRespuesta);
      page.on('requestfailed', alFallo);
      await irA(page, '/mi-perfil');
      await perfil.isReady();
      await expect.poll(() => fallos, { timeout: 10000 }).toBeGreaterThan(0);
      const src = await esperarSrc(perfil.foto, LOGO_AVATAR_FILENAME);
      expect(src, 'Un archivo ausente muestra el logo').toContain(LOGO_AVATAR_FILENAME);
      await page.waitForTimeout(800);
      expect(fallos, 'El 404 no se pide en bucle').toBeLessThan(5);
      page.off('response', alRespuesta);
      page.off('requestfailed', alFallo);
      await expect(perfil.botonQuitarFoto, 'La ficha sigue teniendo una ruta propia').toBeVisible();
    });

    await test.step('quitar la foto vuelve al logo y limpia el header', async () => {
      await perfil.botonQuitarFoto.click();
      await expect(perfil.confirmacionQuitar, 'Pide confirmación').toBeVisible();
      const confirmacionFuera = await perfil.confirmacionQuitar.evaluate((el) => el.closest('form') === null);
      expect(confirmacionFuera, 'La confirmación está fuera del formulario, bajo el avatar').toBe(true);
      const cajaConfirmacion = await perfil.confirmacionQuitar.boundingBox();
      const cajaNombreAlQuitar = await perfil.nombre.boundingBox();
      expect(cajaConfirmacion, 'La confirmación tiene caja').not.toBeNull();
      expect(cajaNombreAlQuitar, 'El nombre sigue en el formulario').not.toBeNull();
      expect(cajaNombreAlQuitar!.y, 'El nombre queda bajo la confirmación').toBeGreaterThan(cajaConfirmacion!.y);
      await perfil.botonCancelarQuitar.click();
      await expect(perfil.botonQuitarFoto, 'Cancelar deja la foto').toBeVisible();
      await perfil.botonQuitarFoto.click();
      await perfil.botonConfirmarQuitar.click();
      await expect(page.getByText('Foto eliminada'), 'Confirma que se quitó').toBeVisible();
      await expect(perfil.botonQuitarFoto, 'Sin foto propia desaparece Quitar foto').toHaveCount(0);
      const src = await srcDe(perfil.foto);
      expect(src, 'El perfil vuelve al logo').toContain(LOGO_AVATAR_FILENAME);
      await expect(header.fotoCuenta, 'El header vuelve a las iniciales').toHaveCount(0);
    });
  });
});

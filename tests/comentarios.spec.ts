import { expect, test, type Page } from '@playwright/test';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { aplicarSesion } from './helpers/sesionNavegador';
import { cuentaJugadorPrincipal, cuentaJugadorSinAdmin, cuentaJugadorSinFicha } from './helpers/cuentasJugador';
import { fillControlado } from './helpers/fillControlado';
import { rutaGrupo } from './helpers/grupoPrueba';
import { irA } from './helpers/irA';
import {
  borrarFila,
  crearPartidoDePrueba,
  equiposYTemporadaActual,
  headersAdmin,
} from './helpers/partidoDePrueba';
import { ComentariosPartidoPage, HomePage, PartidoDetallePage } from './pageobjects';

function marca() {
  return `zzc${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

async function marcarJugado(id: number) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const respuesta = await fetch(`${url}/rest/v1/partidos?id=eq.${id}`, {
    method: 'PATCH',
    headers: await headersAdmin(),
    body: JSON.stringify({ equipo1_goles: 2, equipo2_goles: 1 }),
  });
  expect(respuesta.ok, 'El partido de prueba queda con resultado').toBeTruthy();
}

async function crearJugado(page: Page) {
  const partido = await crearPartidoDePrueba(page);
  await marcarJugado(partido.id);
  return partido;
}

function restarSegundos(iso: string, segundos: number): string {
  const [dia, hora] = iso.split('T');
  const [anio, mes, diaNum] = dia.split('-').map(Number);
  const [hh, mm, ss] = hora.split(':').map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, diaNum, hh, mm, ss - segundos));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${fecha.getUTCFullYear()}-${pad(fecha.getUTCMonth() + 1)}-${pad(fecha.getUTCDate())}T${pad(fecha.getUTCHours())}:${pad(fecha.getUTCMinutes())}:${pad(fecha.getUTCSeconds())}`;
}

async function crearJugadoReciente(page: Page) {
  const { equipo1Id, equipo2Id, temporada } = await equiposYTemporadaActual(page);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  let ultimo = '';
  for (let intento = 0; intento < 12; intento += 1) {
    const fecha = restarSegundos(nowInLeagueTimezone(), 90 + intento * 11);
    const res = await fetch(`${url}/rest/v1/partidos`, {
      method: 'POST',
      headers: await headersAdmin(),
      body: JSON.stringify({
        fecha,
        temporada_id: temporada.id,
        grupo_id: temporada.grupo_id,
        equipo1_id: equipo1Id,
        equipo2_id: equipo2Id,
        equipo1_goles: 2,
        equipo2_goles: 1,
      }),
    });
    const body = await res.text();
    if (res.status === 409 || body.includes('23505')) {
      ultimo = body;
      continue;
    }
    expect(res.ok, `El partido reciente se crea (${res.status} ${body})`).toBeTruthy();
    const [partido] = JSON.parse(body) as { id: number }[];
    return { id: partido.id, fecha };
  }
  throw new Error(`No hubo hueco para el partido reciente (${ultimo})`);
}

async function abrirDetalle(page: Page, partidoId: number) {
  const detalle = new PartidoDetallePage(page);
  await irA(page, rutaGrupo(`/partidoDetalle/${partidoId}`));
  await detalle.esperarDetalle();
  return detalle;
}

test('comentar, reaccionar, editar y borrar lo propio en un partido jugado', { tag: '@smoke' }, async ({ page }) => {
  const cuenta = cuentaJugadorPrincipal();
  await aplicarSesion(page, cuenta.email, cuenta.password);
  const partido = await crearJugado(page);
  const comentarios = new ComentariosPartidoPage(page);
  const texto = `comentario ${marca()}`;
  const editado = `editado ${marca()}`;

  try {
    await test.step('la sección aparece debajo del resultado y el vacío invita a comentar', async () => {
      await abrirDetalle(page, partido.id);
      await expect(comentarios.seccion, 'Un partido jugado muestra Comentarios').toBeVisible({ timeout: 20000 });
      await expect(comentarios.titulo, 'El título cuenta los comentarios').toHaveText(/Comentarios · \d+/);
      await expect(comentarios.vacio, 'Sin comentarios se ve el texto de comunidad').toHaveText(
        'Nadie ha dicho nada aún. ¿Qué tal fue el partido?',
      );
      await expect(comentarios.input, 'La caja ya está visible').toBeVisible();
      await expect(comentarios.input, 'El placeholder pide el comentario').toHaveAttribute(
        'placeholder',
        'Escribe un comentario…',
      );
      await expect(comentarios.publicar, 'Publicar está desactivado con la caja vacía').toBeDisabled();
    });

    await test.step('el contador aparece a partir de 400 caracteres', async () => {
      await fillControlado(comentarios.input, 'x'.repeat(399));
      await expect(comentarios.contador, 'Con 399 caracteres aún no hay contador').toHaveCount(0);
      await fillControlado(comentarios.input, 'x'.repeat(400));
      await expect(comentarios.contador, 'Desde 400 caracteres se ve el contador').toHaveText('400/500');
      await fillControlado(comentarios.input, '');
      await expect(comentarios.publicar, 'Al vaciar la caja Publicar se desactiva').toBeDisabled();
    });

    await test.step('publicar un comentario propio', async () => {
      await fillControlado(comentarios.input, texto);
      await expect(comentarios.publicar, 'Con texto Publicar se activa').toBeEnabled();
      await comentarios.publicar.click();
      await expect(comentarios.comentarioPorTexto(texto), 'El comentario publicado aparece en la lista').toBeVisible();
      await expect(comentarios.titulo, 'El título pasa a contar uno').toHaveText('Comentarios · 1');
    });

    await test.step('los chips de reacción se marcan y se desmarcan', async () => {
      const fuego = comentarios.reaccion('🔥');
      await expect(fuego, 'El chip de fuego empieza sin marcar').toHaveAttribute('data-marcada', 'false');
      await fuego.click();
      await expect(fuego, 'Al tocar el chip queda marcado').toHaveAttribute('data-marcada', 'true');
      await expect(page.getByTestId('reaccion-contador-🔥'), 'El contador de fuego sube a 1').toHaveText('1');
      await fuego.click();
      await expect(fuego, 'Al tocarlo otra vez se desmarca').toHaveAttribute('data-marcada', 'false');
      await expect(page.getByTestId('reaccion-contador-🔥'), 'El contador de fuego vuelve a 0').toHaveText('0');
    });

    await test.step('el autor edita y borra lo suyo con confirmación', async () => {
      const item = comentarios.comentarioPorTexto(texto);
      await item.getByTestId('comentario-menu').click();
      await page.getByTestId('comentario-editar').click();
      await fillControlado(comentarios.input, editado);
      await comentarios.publicar.click();
      await expect(comentarios.comentarioPorTexto(editado), 'El texto editado sustituye al anterior').toBeVisible();
      await expect(comentarios.comentarioPorTexto(texto), 'El texto original ya no está').toHaveCount(0);

      await comentarios.comentarioPorTexto(editado).getByTestId('comentario-menu').click();
      await page.getByTestId('comentario-borrar').click();
      await expect(comentarios.dialogoBorrar, 'Pide confirmación antes de borrar').toBeVisible();
      await expect(comentarios.dialogoBorrar, 'La confirmación usa el texto pedido').toContainText('¿Borrar este comentario?');
      await comentarios.cancelarBorrar.click();
      await expect(comentarios.comentarioPorTexto(editado), 'Cancelar deja el comentario').toBeVisible();

      await comentarios.comentarioPorTexto(editado).getByTestId('comentario-menu').click();
      await page.getByTestId('comentario-borrar').click();
      await comentarios.confirmarBorrar.click();
      await expect(comentarios.comentarioPorTexto(editado), 'Tras confirmar el comentario desaparece').toHaveCount(0);
    });
  } finally {
    await borrarFila('partidos', partido.id);
  }
});

test('la lista va del más antiguo al más reciente y el inicio enseña el recuento', async ({ page }) => {
  const cuenta = cuentaJugadorPrincipal();
  await aplicarSesion(page, cuenta.email, cuenta.password);
  const partido = await crearJugadoReciente(page);
  const primero = `primero ${marca()}`;
  const segundo = `segundo ${marca()}`;
  const comentarios = new ComentariosPartidoPage(page);

  try {
    await test.step('dos comentarios del test quedan en orden cronológico', async () => {
      await abrirDetalle(page, partido.id);
      await expect(comentarios.seccion, 'La sección de comentarios carga').toBeVisible({ timeout: 20000 });
      await fillControlado(comentarios.input, primero);
      await comentarios.publicar.click();
      await expect(comentarios.comentarioPorTexto(primero), 'El primer comentario aparece').toBeVisible();
      await fillControlado(comentarios.input, segundo);
      await comentarios.publicar.click();
      await expect(comentarios.comentarioPorTexto(segundo), 'El segundo comentario aparece').toBeVisible();
      const textos = await comentarios.items.getByTestId('comentario-texto').allTextContents();
      const indicePrimero = textos.findIndex((valor) => valor.includes(primero));
      const indiceSegundo = textos.findIndex((valor) => valor.includes(segundo));
      expect(indicePrimero, 'El comentario más antiguo está en la lista').toBeGreaterThanOrEqual(0);
      expect(indiceSegundo, 'El más reciente va después del más antiguo').toBeGreaterThan(indicePrimero);
    });

    await test.step('el inicio enseña 💬 y 🔥 en la tarjeta del último partido', async () => {
      await comentarios.reaccion('🔥').click();
      await expect(comentarios.reaccion('🔥'), 'La reacción de fuego queda marcada').toHaveAttribute('data-marcada', 'true');
      const home = new HomePage(page);
      await home.goto();
      await home.isReady();
      await expect(home.divUltimoPartido, 'La tarjeta del último partido es la del test').toHaveAttribute(
        'data-partido-id',
        String(partido.id),
      );
      await expect(comentarios.lineaInicio, 'La tarjeta del último partido resume comentarios y reacciones').toHaveText(
        '💬 2 · 🔥 1',
      );
      await home.clickUltimoPartido();
      await expect(comentarios.seccion, 'La línea del inicio abre el detalle con comentarios').toBeVisible();
    });
  } finally {
    await borrarFila('partidos', partido.id);
  }
});

test('el admin borra un comentario ajeno', async ({ page }) => {
  const jugador = cuentaJugadorSinAdmin();
  await aplicarSesion(page, jugador.email, jugador.password);
  const partido = await crearJugado(page);
  const texto = `ajeno ${marca()}`;
  const comentarios = new ComentariosPartidoPage(page);

  try {
    await test.step('un jugador publica el comentario', async () => {
      await abrirDetalle(page, partido.id);
      await expect(comentarios.seccion, 'El jugador ve la sección').toBeVisible({ timeout: 20000 });
      await fillControlado(comentarios.input, texto);
      await comentarios.publicar.click();
      await expect(comentarios.comentarioPorTexto(texto), 'El comentario ajeno queda publicado').toBeVisible();
    });

    await test.step('el admin lo borra desde el menú', async () => {
      const adminEmail = process.env.TEST_USER_EMAIL || 'admin@futbolegas.com';
      const adminPassword = process.env.TEST_USER_PASSWORD || 'password123';
      await aplicarSesion(page, adminEmail, adminPassword);
      await abrirDetalle(page, partido.id);
      await expect(comentarios.comentarioPorTexto(texto), 'El admin ve el comentario ajeno').toBeVisible({ timeout: 20000 });
      await comentarios.comentarioPorTexto(texto).getByTestId('comentario-menu').click();
      await expect(page.getByTestId('comentario-editar'), 'El admin no edita un comentario ajeno').toHaveCount(0);
      await page.getByTestId('comentario-borrar').click();
      await comentarios.confirmarBorrar.click();
      await expect(comentarios.comentarioPorTexto(texto), 'El comentario ajeno desaparece').toHaveCount(0);
    });
  } finally {
    await borrarFila('partidos', partido.id);
  }
});

test('un usuario de fuera del grupo no ve ni escribe comentarios', async ({ page }) => {
  const miembro = cuentaJugadorPrincipal();
  await aplicarSesion(page, miembro.email, miembro.password);
  const partido = await crearJugado(page);
  const texto = `privado ${marca()}`;

  try {
    const alta = await page.request.post(`/api/partidos/${partido.id}/comentarios`, { data: { texto } });
    expect(alta.status(), 'El miembro publica el comentario de prueba').toBe(201);

    const fuera = cuentaJugadorSinFicha();
    await aplicarSesion(page, fuera.email, fuera.password);

    await test.step('la API no entrega ni acepta comentarios de quien no es del grupo', async () => {
      const lectura = await page.request.get(`/api/partidos/${partido.id}/comentarios`);
      expect(lectura.status(), 'Quien no es miembro no lee los comentarios').toBeGreaterThanOrEqual(400);
      const cuerpo = await lectura.text();
      expect(cuerpo.includes(texto), 'La respuesta no filtra el texto del comentario').toBeFalsy();

      const escritura = await page.request.post(`/api/partidos/${partido.id}/comentarios`, {
        data: { texto: `fuera ${marca()}` },
      });
      expect(escritura.status(), 'Quien no es miembro no publica').toBeGreaterThanOrEqual(400);

      const reaccion = await page.request.post(`/api/partidos/${partido.id}/reacciones`, {
        data: { emoji: '⚽' },
      });
      expect(reaccion.status(), 'Quien no es miembro no reacciona').toBeGreaterThanOrEqual(400);
    });
  } finally {
    await aplicarSesion(page, miembro.email, miembro.password);
    await borrarFila('partidos', partido.id);
  }
});

test('no se puede comentar un partido que aún no se ha jugado', async ({ page }) => {
  const cuenta = cuentaJugadorPrincipal();
  await aplicarSesion(page, cuenta.email, cuenta.password);
  const partido = await crearPartidoDePrueba(page);
  const comentarios = new ComentariosPartidoPage(page);

  try {
    await test.step('la sección no aparece y la API rechaza el comentario', async () => {
      await abrirDetalle(page, partido.id);
      await expect(page.getByTestId('partido-detalle'), 'El detalle del partido carga').toBeVisible();
      await expect(comentarios.seccion, 'Sin resultado no hay sección de comentarios').toHaveCount(0);

      const escritura = await page.request.post(`/api/partidos/${partido.id}/comentarios`, {
        data: { texto: `pronto ${marca()}` },
      });
      expect(escritura.status(), 'Comentar un partido no jugado se rechaza').toBe(409);

      const reaccion = await page.request.post(`/api/partidos/${partido.id}/reacciones`, {
        data: { emoji: '👏' },
      });
      expect(reaccion.status(), 'Reaccionar a un partido no jugado se rechaza').toBe(409);
    });
  } finally {
    await borrarFila('partidos', partido.id);
  }
});


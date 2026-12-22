import { expect, test, type Page } from '@playwright/test';
import { ResumenPage } from './pageobjects';
import { aplicarSesion } from './helpers/sesionNavegador';
import { cuentaJugadorPrincipal } from './helpers/cuentasJugador';
import { borrarFila, crearPartidoDePrueba, headersAdmin } from './helpers/partidoDePrueba';

function credencialesAdmin() {
  return {
    email: process.env.TEST_USER_EMAIL || 'admin@litoralbeach.com',
    password: process.env.TEST_USER_PASSWORD || 'password123',
  };
}

async function abrirResumen(page: Page) {
  const resumen = new ResumenPage(page);
  await resumen.goto();
  await resumen.isReady();
  return resumen;
}

async function dejarSinResultado(id: number) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  expect(url, 'La URL local de Supabase está configurada').toBeTruthy();
  const respuesta = await fetch(`${url}/rest/v1/partidos?id=eq.${id}`, {
    method: 'PATCH',
    headers: await headersAdmin(),
    body: JSON.stringify({ equipo1_goles: null, equipo2_goles: null }),
  });
  expect(respuesta.ok, 'El partido de prueba queda sin resultado').toBeTruthy();
}

test('en escritorio el inicio es el resumen, en solo lectura', { tag: '@smoke' }, async ({ page }) => {
  const resumen = await abrirResumen(page);

  await test.step('el logo y Resumen apuntan al inicio, y /resumen vuelve ahí', async () => {
    await expect(resumen.logo, 'El logo abre el inicio').toHaveAttribute('href', '/');
    await expect(resumen.linkResumen, 'La entrada Resumen abre el inicio').toHaveAttribute('href', '/');
    await expect(resumen.linkResumen, 'Resumen es la página actual').toHaveAttribute('aria-current', 'page');

    await resumen.goto('/resumen');
    await resumen.isReady();
    await expect(page, 'La ruta provisional vuelve al inicio').toHaveURL(/\/$/);
    await expect(resumen.linkResumen, 'Resumen sigue siendo la página actual').toHaveAttribute('aria-current', 'page');
  });

  await test.step('la rejilla es de ocho y cuatro columnas', async () => {
    const izquierda = await resumen.columnaProximo.boundingBox();
    const derecha = await resumen.columnaLateral.boundingBox();
    expect(izquierda && derecha, 'Las dos columnas están en pantalla').toBeTruthy();
    const proporcion = izquierda!.width / (izquierda!.width + derecha!.width);
    expect(proporcion, 'La columna del próximo partido ocupa ocho de doce').toBeGreaterThan(0.6);
    expect(proporcion, 'La columna lateral ocupa cuatro de doce').toBeLessThan(0.75);
    expect(izquierda!.x, 'El próximo partido queda a la izquierda').toBeLessThan(derecha!.x);
  });

  await test.step('sin sesión no hay acciones de admin ni el aviso, y el nivel sigue oculto', async () => {
    await expect(resumen.cuenta, 'No hay sesión de admin').toHaveAttribute('data-es-admin', 'false');
    await expect(resumen.aviso, 'Sin sesión no aparece el aviso de resultado pendiente').toHaveCount(0);
    await expect(resumen.editarFecha, 'Sin sesión no se edita la fecha').toHaveCount(0);
    await expect(resumen.armarEquipos, 'Sin sesión no se arman equipos').toHaveCount(0);
    await expect(resumen.anadirJugador, 'Sin sesión no se añaden jugadores').toHaveCount(0);
    await expect(resumen.quitarJugador, 'Sin sesión no se quita a nadie').toHaveCount(0);
    await expect(resumen.crearPartido, 'Sin sesión no se crea el partido').toHaveCount(0);
    await expect(resumen.raiz.getByTestId('jugador-nivel'), 'Sin sesión el nivel sigue oculto').toHaveCount(0);
    if (await resumen.raiz.getByTestId('equipos-armados').count()) {
      await expect(resumen.campo, 'Si los equipos ya están armados se ve la cancha').toBeVisible();
    } else if (await resumen.ficha.count()) {
      await expect(resumen.raiz.getByTestId('entrar-para-apuntarte'), 'Sin sesión la ficha invita a entrar').toBeVisible();
    }
  });

  await test.step('la clasificación muestra como mucho cinco y Ver completa', async () => {
    const respuesta = await page.request.get('/api/clasificacion');
    expect(respuesta.ok(), 'La clasificación responde').toBeTruthy();
    const cuerpo = await respuesta.json() as { data?: unknown[] };
    const total = Array.isArray(cuerpo.data) ? cuerpo.data.length : 0;
    await expect(resumen.filasClasificacion, 'Hay como mucho cinco filas').toHaveCount(Math.min(5, total));
    await expect(resumen.verCompleta, 'El enlace se llama Ver completa').toHaveText('Ver completa');
    await expect(resumen.verCompleta, 'Ver completa abre la clasificación').toHaveAttribute('href', '/clasificacion');
    await resumen.verCompleta.click();
    await expect(page, 'Ver completa abre la clasificación').toHaveURL(/\/clasificacion$/);
    await expect(page.getByTestId('clasificacionTable'), 'La clasificación completa está montada').toBeVisible();
    await resumen.goto();
    await resumen.isReady();
  });

  await test.step('últimos partidos tiene como mucho cinco filas, en fecha descendente', async () => {
    const respuesta = await page.request.get('/api/partidos?filter=ultimos');
    expect(respuesta.ok(), 'Los últimos partidos responden').toBeTruthy();
    const cuerpo = await respuesta.json() as { data?: { id: number; fecha: string }[] };
    const api = Array.isArray(cuerpo.data) ? cuerpo.data : [];
    expect(api.length, 'La API no pasa de cinco').toBeLessThanOrEqual(5);

    if (api.length === 0) {
      await expect(resumen.ultimos, 'Sin partidos pasados no se muestra la tarjeta').toHaveCount(0);
      return;
    }

    await expect(resumen.filasUltimos, 'La pantalla muestra los mismos partidos que la API').toHaveCount(api.length);
    const fechas: string[] = [];
    for (let indice = 0; indice < api.length; indice += 1) {
      const fila = resumen.filasUltimos.nth(indice);
      await expect(fila, 'La fila es de ese partido').toHaveAttribute('data-partido-id', String(api[indice].id));
      const fecha = await fila.getAttribute('data-fecha');
      expect(fecha, 'La fila lleva su fecha').toBe(api[indice].fecha);
      fechas.push(fecha!);
      await expect(fila.getByTestId('camiseta-equipo'), 'La fila lleva las dos camisetas').toHaveCount(2);
      await expect(fila.getByTestId('nombre-equipo'), 'La fila nombra a los dos equipos').toHaveCount(2);
      await expect(fila.getByTestId('marcador-fila'), 'El marcador usa cifras tabulares').toHaveClass(/tabular-nums/);
      const estado = await fila.getByTestId('marcador-fila').getAttribute('data-estado');
      const nombre1 = fila.getByTestId('nombre-equipo').nth(0);
      const nombre2 = fila.getByTestId('nombre-equipo').nth(1);
      if (estado === 'equipo1' || estado === 'equipo2') {
        const ganador = estado === 'equipo1' ? nombre1 : nombre2;
        const perdedor = estado === 'equipo1' ? nombre2 : nombre1;
        await expect(ganador, 'El nombre ganador va en negrita').toHaveClass(/font-bold/);
        await expect(perdedor, 'El nombre perdedor queda atenuado').toHaveClass(/text-muted-foreground/);
        await expect(fila.getByTestId('goles-ganador'), 'Solo el ganador va en negrita').toHaveCount(1);
        await expect(fila.getByTestId('goles-ganador'), 'El ganador usa negrita').toHaveClass(/font-bold/);
        await expect(fila.getByTestId('goles-marcador'), 'Los goles del perdedor quedan atenuados').toHaveClass(/text-muted-foreground/);
      } else if (estado === 'empate') {
        await expect(nombre1, 'El empate no marca al local como perdedor').not.toHaveClass(/text-muted-foreground/);
        await expect(nombre2, 'El empate no marca al visitante como perdedor').not.toHaveClass(/text-muted-foreground/);
        await expect(nombre1, 'El empate no pone un nombre en negrita').not.toHaveClass(/font-bold/);
        await expect(nombre2, 'El empate no pone el otro nombre en negrita').not.toHaveClass(/font-bold/);
        await expect(fila.getByTestId('goles-ganador'), 'Sin ganador no hay un marcador en negrita').toHaveCount(0);
        await expect(fila.getByTestId('goles-marcador'), 'Los dos marcadores del empate se ven igual').toHaveCount(2);
      } else {
        await expect(fila.getByTestId('goles-ganador'), 'Sin resultado no hay un marcador en negrita').toHaveCount(0);
        await expect(nombre1, 'Sin resultado no se atenúa un equipo').not.toHaveClass(/text-muted-foreground/);
        await expect(nombre2, 'Sin resultado no se atenúa el otro equipo').not.toHaveClass(/text-muted-foreground/);
      }
    }
    for (let indice = 1; indice < fechas.length; indice += 1) {
      expect(fechas[indice] < fechas[indice - 1], 'Las fechas van de más reciente a más antigua').toBeTruthy();
    }
    if (api.length >= 2) {
      const primero = await resumen.filasUltimos.nth(0).getByTestId('marcador-fila').boundingBox();
      const segundo = await resumen.filasUltimos.nth(1).getByTestId('marcador-fila').boundingBox();
      expect(primero && segundo, 'Hay dos marcadores medibles').toBeTruthy();
      expect(Math.abs(primero!.x - segundo!.x), 'Los marcadores quedan en la misma columna').toBeLessThan(2);
      expect(Math.abs(primero!.width - segundo!.width), 'Los marcadores tienen el mismo ancho').toBeLessThan(2);
    }
    await expect(resumen.verTodos, 'El enlace se llama Ver todos').toHaveText('Ver todos');
    await expect(resumen.verTodos, 'Ver todos abre Partidos').toHaveAttribute('href', '/partidos');
  });

  await test.step('una fila abre el detalle y Ver todos abre Partidos', async () => {
    if (await resumen.filasUltimos.count() === 0) {
      await expect(resumen.ultimos, 'No hay filas que abrir').toHaveCount(0);
      return;
    }
    const fila = resumen.filasUltimos.first();
    const id = await fila.getAttribute('data-partido-id');
    await fila.click();
    await expect(page, 'La fila abre el detalle de ese partido').toHaveURL(new RegExp(`/partidoDetalle/${id}$`));
    await expect(page.getByTestId('partido-detalle'), 'La ficha del partido está montada').toBeVisible();
    await resumen.goto();
    await resumen.isReady();
    await resumen.verTodos.click();
    await expect(page, 'Ver todos abre Partidos').toHaveURL(/\/partidos$/);
    await expect(page.getByTestId('season-selector'), 'La página de partidos está montada').toBeVisible();
  });
});

test('un jugador ve el resumen sin acciones de admin ni el aviso', { tag: '@smoke' }, async ({ page }) => {
  const cuenta = cuentaJugadorPrincipal();

  await test.step('entra como jugador', async () => {
    await aplicarSesion(page, cuenta.email, cuenta.password);
  });

  const resumen = await abrirResumen(page);

  await test.step('no hay aviso ni botones de admin, y conserva la ficha del próximo partido', async () => {
    await expect(resumen.cuenta, 'La ficha de jugador no es admin').toHaveAttribute('data-es-admin', 'false');
    await expect(resumen.aviso, 'Un jugador no ve el aviso de resultado pendiente').toHaveCount(0);
    await expect(resumen.guardarResultado, 'Un jugador no guarda el resultado').toHaveCount(0);
    await expect(resumen.editarFecha, 'Un jugador no edita la fecha').toHaveCount(0);
    await expect(resumen.armarEquipos, 'Un jugador no arma equipos').toHaveCount(0);
    await expect(resumen.anadirJugador, 'Un jugador no añade convocados').toHaveCount(0);
    await expect(resumen.quitarJugador, 'Un jugador no quita convocados').toHaveCount(0);
    await expect(resumen.crearPartido, 'Un jugador no crea el partido').toHaveCount(0);
    await expect(resumen.raiz.getByTestId('entrar-para-apuntarte'), 'Con sesión no se le pide entrar').toHaveCount(0);

    if (await resumen.raiz.getByTestId('equipos-armados').count()) {
      await expect(resumen.campo, 'Si los equipos ya están armados se ve la cancha').toBeVisible();
    } else if (await resumen.ficha.count()) {
      const tuEstado = resumen.raiz.getByTestId('tu-estado');
      const soloLectura = resumen.raiz.getByTestId('estado-solo-lectura');
      const sinFicha = resumen.raiz.getByTestId('sin-ficha');
      await expect(
        tuEstado.or(soloLectura).or(sinFicha),
        'El jugador conserva su estado o la inscripción',
      ).toBeVisible();
    }
  });
});

test('el admin ve el aviso de resultado pendiente y las mismas acciones del próximo partido', { tag: '@smoke' }, async ({ page }) => {
  test.setTimeout(120000);
  const { email, password } = credencialesAdmin();
  let partidoId: number | null = null;

  try {
    await test.step('entra como admin y deja un partido jugado sin resultado', async () => {
      await aplicarSesion(page, email, password);
      const creado = await crearPartidoDePrueba(page);
      partidoId = creado.id;
      await dejarSinResultado(creado.id);
    });

    const resumen = await abrirResumen(page);

    await test.step('el aviso ocupa el ancho y Guardar resultado abre el diálogo', async () => {
      await expect(resumen.cuenta, 'La sesión es de admin').toHaveAttribute('data-es-admin', 'true');
      await expect(resumen.aviso, 'El admin ve el aviso de resultado pendiente').toBeVisible();
      await expect(resumen.guardarResultado, 'El botón se llama Guardar resultado').toHaveText('Guardar resultado');
      const aviso = await resumen.aviso.boundingBox();
      const rejilla = await resumen.rejilla.boundingBox();
      expect(aviso && rejilla, 'El aviso y la rejilla están en pantalla').toBeTruthy();
      expect(Math.abs(aviso!.width - rejilla!.width), 'El aviso ocupa el mismo ancho que la rejilla').toBeLessThan(2);

      await resumen.guardarResultado.click();
      await expect(page.getByTestId('guardar-resultado-card'), 'Se abre el diálogo de guardar resultado').toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('guardar-resultado-card'), 'Cerrar el diálogo no guarda el resultado').toBeHidden();
    });

    await test.step('Crear partido solo aparece en la tarjeta vacía del resumen', async () => {
      if (await resumen.vacio.count()) {
        await expect(resumen.vacio.getByTestId('crear-partido-resumen'), 'El botón está dentro de la tarjeta vacía').toBeVisible();
        await expect(resumen.crearPartido, 'El botón se llama Crear partido').toHaveText('Crear partido');
        await resumen.crearPartido.click();
        await expect(page.getByTestId('crear-partido-panel'), 'Se abre el calendario para programar').toBeVisible();
        await expect(page.getByTestId('crear-partido-hora'), 'La hora es la del flujo de administración').toHaveValue('21:30');
        await expect(page.getByTestId('programar-partido-resumen'), 'Sin día elegido no se programa').toBeDisabled();
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('crear-partido-panel'), 'El calendario se cierra').toBeHidden();
      } else {
        await expect(resumen.crearPartido, 'Con partido programado no se ofrece crear otro').toHaveCount(0);
      }
    });

    await test.step('Armar equipos y Editar fecha coinciden con la ficha de próximo partido', async () => {
      const editar = await resumen.editarFecha.count();
      const armar = await resumen.armarEquipos.count();
      const anadir = await resumen.anadirJugador.count();
      await resumen.goto('/proximoPartido');
      await expect(page.getByTestId('proximo-partido'), 'La ficha resolvió la sesión').toHaveAttribute('data-auth-resuelta', 'true', { timeout: 30000 });
      await expect(page.getByTestId('editarPartidoFecha'), 'Editar fecha coincide con la ficha').toHaveCount(editar);
      await expect(page.getByTestId('armarEquiposProximoPartido'), 'Armar equipos coincide con la ficha').toHaveCount(armar);
      await expect(page.getByTestId('agregarJugadorPartido'), 'Añadir jugador coincide con la ficha').toHaveCount(anadir);
      if (await page.getByTestId('proximo-partido-ficha').count()) {
        await expect(page.getByTestId('crear-partido-resumen'), 'Con partido programado no se ofrece crear otro').toHaveCount(0);
      } else {
        await expect(page.getByTestId('crear-partido-resumen'), 'Sin partido, el admin puede crearlo desde la ficha').toBeVisible();
      }
    });
  } finally {
    if (partidoId != null) await borrarFila('partidos', partidoId);
  }
});

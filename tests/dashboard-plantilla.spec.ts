import { expect, test, type Locator } from '@playwright/test';
import { PlantillaPage } from './pageobjects';
import { adminRest } from './helpers/adminRest';
import { borrarFila } from './helpers/partidoDePrueba';
import { aplicarSesion } from './helpers/sesionNavegador';
import { irA } from './helpers/irA';
import { rutaGrupo } from './helpers/grupoPrueba';
import { cuentaJugadorSinAdmin } from './helpers/cuentasJugador';

function credencialesAdmin() {
  return {
    email: process.env.TEST_USER_EMAIL || 'admin@futbolegas.com',
    password: process.env.TEST_USER_PASSWORD || 'password123',
  };
}

function marcaUnica() {
  return `zzp${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

function dorsalLibre() {
  return 80000 + Math.floor(Math.random() * 15000);
}

async function crearJugador(nombre: string, dorsal: number) {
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
  expect(response.ok, `El jugador de prueba se crea (${response.status})`).toBeTruthy();
  const filas = await response.json() as { id: number }[];
  expect(filas.length, 'La alta devuelve el jugador creado').toBe(1);
  const gruposRes = await adminRest('/rest/v1/grupos?select=id&slug=eq.ex-compis-uni');
  expect(gruposRes.ok, `El grupo de prueba se puede leer (${gruposRes.status})`).toBeTruthy();
  const grupos = await gruposRes.json() as { id: number }[];
  expect(grupos.length, 'Existe el grupo de prueba').toBe(1);
  const miembro = await adminRest('/rest/v1/grupo_miembros', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({
      grupo_id: grupos[0].id,
      jugador_id: filas[0].id,
      rol: 'jugador',
      dorsal,
      nivel: 'paquete',
      activo: true,
    }),
  });
  expect(miembro.ok, `El jugador de prueba entra en el grupo (${miembro.status})`).toBeTruthy();
  return filas[0].id;
}

function estaOrdenado(
  valores: string[],
  direccion: 'asc' | 'desc',
  comparar: (a: string, b: string) => number,
) {
  for (let indice = 1; indice < valores.length; indice += 1) {
    const diff = comparar(valores[indice - 1], valores[indice]);
    if (direccion === 'asc' && diff > 0) return false;
    if (direccion === 'desc' && diff < 0) return false;
  }
  return true;
}

async function leerTextos(filas: Locator, testId: string) {
  return filas.getByTestId(testId).evaluateAll((nodos) => nodos.map((nodo) => (nodo.textContent ?? '').trim()));
}

async function leerAtributo(filas: Locator, testId: string, atributo: string) {
  return filas.getByTestId(testId).evaluateAll(
    (nodos, nombre) => nodos.map((nodo) => nodo.getAttribute(nombre) ?? ''),
    atributo,
  );
}

async function comprobarOrden(
  plantilla: PlantillaPage,
  clave: 'dorsal' | 'nombre' | 'posicion' | 'nivel' | 'admin' | 'vinculada' | 'temporadas' | 'jugados',
  leer: () => Promise<string[]>,
  comparar: (a: string, b: string) => number,
) {
  const boton = plantilla.ordenar(clave);
  const cabeza = boton.locator('..');
  for (let intento = 0; intento < 2; intento += 1) {
    if (await cabeza.getAttribute('aria-sort') === 'ascending') break;
    await boton.click();
  }
  await expect(cabeza, `La columna ${clave} anuncia orden ascendente`).toHaveAttribute('aria-sort', 'ascending');
  const ascendente = await leer();
  expect(estaOrdenado(ascendente, 'asc', comparar), `La columna ${clave} queda en orden ascendente`).toBeTruthy();

  await boton.click();
  await expect(cabeza, `La columna ${clave} anuncia orden descendente`).toHaveAttribute('aria-sort', 'descending');
  const descendente = await leer();
  expect(estaOrdenado(descendente, 'desc', comparar), `La columna ${clave} queda en orden descendente`).toBeTruthy();

  if (new Set(ascendente).size > 1) {
    expect(ascendente.join('\n') === descendente.join('\n'), `Ordenar ${clave} cambia la secuencia`).toBeFalsy();
  }
}

const RANGO_POSICION: Record<string, number> = { defensa: 0, mediocampista: 1, delantero: 2, '': 99 };
const RANGO_NIVEL: Record<string, number> = { paquete: 0, federado: 1, leyenda: 2, '': 99 };

async function columnasPublicas(plantilla: PlantillaPage) {
  await expect(plantilla.tabla, 'Quien no es admin ve la plantilla pública').toHaveAttribute('data-vista', 'publica');
  await expect(plantilla.ordenar('dorsal'), 'Hay columna Dorsal').toHaveText('Dorsal');
  await expect(plantilla.ordenar('nombre'), 'Hay columna Nombre').toHaveText('Nombre');
  await expect(plantilla.ordenar('temporadas'), 'Hay columna Temporadas').toHaveText('Temporadas');
  await expect(plantilla.ordenar('jugados'), 'Hay columna Jugados').toHaveText('Jugados');
  await expect(plantilla.ordenar('posicion'), 'No hay columna Posición').toHaveCount(0);
  await expect(plantilla.ordenar('nivel'), 'No hay columna Nivel').toHaveCount(0);
  await expect(plantilla.ordenar('admin'), 'No hay columna Admin').toHaveCount(0);
  await expect(plantilla.ordenar('vinculada'), 'No hay columna Cuenta vinculada').toHaveCount(0);
  await expect(plantilla.editar, 'No se edita').toHaveCount(0);
}

test('en escritorio la plantilla de un jugador usa las columnas del móvil', { tag: '@smoke' }, async ({ page }) => {
  const plantilla = new PlantillaPage(page);
  const cuenta = cuentaJugadorSinAdmin();

  await test.step('Plantilla del menú abre la tabla', async () => {
    await aplicarSesion(page, cuenta.email, cuenta.password);
    await irA(page, rutaGrupo('/'));
    await plantilla.linkPlantilla.click();
    await expect(page, 'La entrada abre /jugadores').toHaveURL(/\/jugadores$/);
    await expect(plantilla.linkPlantilla, 'Plantilla es la página actual').toHaveAttribute('aria-current', 'page');
    await plantilla.isReady();
    await expect(plantilla.cuenta, 'La ficha de jugador no es admin').toHaveAttribute('data-es-admin', 'false');
    await expect(plantilla.tablaMovil, 'La tabla móvil no se ve en escritorio').toBeHidden();
  });

  await test.step('las columnas son dorsal, nombre, temporadas y jugados', async () => {
    await columnasPublicas(plantilla);
    await expect(plantilla.filas, 'La tabla tiene filas').not.toHaveCount(0);
  });

  await test.step('cada columna visible se puede ordenar', async () => {
    await comprobarOrden(plantilla, 'dorsal', () => leerTextos(plantilla.filas, 'plantilla-dorsal'), (a, b) => Number(a) - Number(b));
    await comprobarOrden(
      plantilla,
      'nombre',
      () => leerTextos(plantilla.filas, 'plantilla-nombre'),
      (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }),
    );
    await comprobarOrden(plantilla, 'temporadas', () => leerTextos(plantilla.filas, 'plantilla-temporadas'), (a, b) => Number(a) - Number(b));
    await comprobarOrden(plantilla, 'jugados', () => leerTextos(plantilla.filas, 'plantilla-jugados'), (a, b) => Number(a) - Number(b));
  });

  await test.step('por debajo de lg vuelve la lista móvil', async () => {
    await page.setViewportSize({ width: 1023, height: 800 });
    await expect(plantilla.raiz, 'Por debajo de lg no se ve la tabla de escritorio').toBeHidden();
    await expect(plantilla.tablaMovil, 'Por debajo de lg se ve la plantilla móvil').toBeVisible();

    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(plantilla.tabla, 'En el corte lg vuelve la tabla').toBeVisible({ timeout: 30000 });
    await expect(plantilla.tablaMovil, 'En el corte lg la lista móvil sigue oculta').toBeHidden();
  });
});

test('la búsqueda deja solo los jugadores creados que coinciden', { tag: '@smoke' }, async ({ page }) => {
  const buscado = marcaUnica();
  const apartado = marcaUnica();
  const ids: number[] = [];

  try {
    ids.push(await crearJugador(`Busqueda ${buscado}`, dorsalLibre()));
    ids.push(await crearJugador(`Busqueda ${apartado}`, dorsalLibre()));

    const plantilla = new PlantillaPage(page);
    const { email, password } = credencialesAdmin();
    await aplicarSesion(page, email, password);
    await plantilla.goto();
    await plantilla.isReady();

    await test.step('el texto creado filtra la tabla', async () => {
      await plantilla.busqueda.fill(buscado);
      await expect(plantilla.filas, 'Solo queda la fila que coincide').toHaveCount(1);
      await expect(plantilla.filas.getByTestId('plantilla-nombre'), 'La fila es la del jugador creado').toHaveText(`Busqueda ${buscado}`);
      await expect(plantilla.tabla.getByText(apartado), 'El otro jugador creado no está en el filtro').toHaveCount(0);
    });

    await test.step('al limpiar vuelven los dos jugadores creados', async () => {
      await plantilla.busqueda.fill('');
      await expect(plantilla.tabla.getByText(`Busqueda ${buscado}`), 'El primer jugador creado sigue en la tabla').toBeVisible();
      await expect(plantilla.tabla.getByText(`Busqueda ${apartado}`), 'El segundo jugador creado vuelve a la tabla').toBeVisible();
    });
  } finally {
    for (const id of ids) await borrarFila('jugadores', id);
  }
});

test('un jugador no admin ve las mismas columnas que sin sesión', { tag: '@smoke' }, async ({ page }) => {
  const cuenta = cuentaJugadorSinAdmin();

  await test.step('entra como jugador', async () => {
    await aplicarSesion(page, cuenta.email, cuenta.password);
  });

  const plantilla = new PlantillaPage(page);
  await plantilla.goto();
  await plantilla.isReady();

  await test.step('ve dorsal, nombre, temporadas y jugados, sin lápiz', async () => {
    await expect(plantilla.cuenta, 'La ficha de jugador no es admin').toHaveAttribute('data-es-admin', 'false');
    await columnasPublicas(plantilla);
    await expect(plantilla.panel, 'No se abre el panel de edición').toHaveCount(0);
    await expect(plantilla.filas, 'La tabla tiene filas').not.toHaveCount(0);
  });

  await test.step('puede ordenar jugados', async () => {
    await comprobarOrden(plantilla, 'jugados', () => leerTextos(plantilla.filas, 'plantilla-jugados'), (a, b) => Number(a) - Number(b));
  });
});

test('el admin edita el jugador creado en el panel lateral', { tag: '@smoke' }, async ({ page }) => {
  const marca = marcaUnica();
  const nombre = `Edicion ${marca}`;
  const nombreNuevo = `Editado ${marca}`;
  const ids: number[] = [];

  try {
    ids.push(await crearJugador(nombre, dorsalLibre()));
    const { email, password } = credencialesAdmin();
    await aplicarSesion(page, email, password);

    const plantilla = new PlantillaPage(page);
    await plantilla.goto();
    await plantilla.isReady();
    await expect(plantilla.cuenta, 'La sesión es de admin').toHaveAttribute('data-es-admin', 'true');

    await test.step('ve las seis columnas y un lápiz por fila', async () => {
      await expect(plantilla.tabla, 'El admin ve la plantilla de administración').toHaveAttribute('data-vista', 'admin');
      await expect(plantilla.ordenar('dorsal'), 'Hay columna Dorsal').toHaveText('Dorsal');
      await expect(plantilla.ordenar('nombre'), 'Hay columna Nombre').toHaveText('Nombre');
      await expect(plantilla.ordenar('posicion'), 'Hay columna Posición').toHaveText('Posición');
      await expect(plantilla.ordenar('nivel'), 'Hay columna Nivel').toHaveText('Nivel');
      await expect(plantilla.ordenar('admin'), 'Hay columna Admin').toHaveText('Admin');
      await expect(plantilla.ordenar('vinculada'), 'Hay columna Cuenta vinculada').toHaveText('Cuenta vinculada');
      await expect(plantilla.ordenar('temporadas'), 'No hay columna Temporadas').toHaveCount(0);
      await expect(plantilla.ordenar('jugados'), 'No hay columna Jugados').toHaveCount(0);
      await expect(plantilla.editar, 'Cada fila tiene lápiz').toHaveCount(await plantilla.filas.count());
    });

    await test.step('posición y nivel se pueden ordenar', async () => {
      await comprobarOrden(
        plantilla,
        'posicion',
        () => leerAtributo(plantilla.filas, 'plantilla-posicion', 'data-posicion'),
        (a, b) => (RANGO_POSICION[a] ?? 99) - (RANGO_POSICION[b] ?? 99),
      );
      await comprobarOrden(
        plantilla,
        'nivel',
        () => leerAtributo(plantilla.filas, 'plantilla-nivel', 'data-nivel'),
        (a, b) => (RANGO_NIVEL[a] ?? 99) - (RANGO_NIVEL[b] ?? 99),
      );
    });

    await test.step('el panel se abre a la derecha solo para ese jugador', async () => {
      await plantilla.busqueda.fill(marca);
      await expect(plantilla.filas, 'La búsqueda deja el jugador creado').toHaveCount(1);
      await plantilla.editar.click();
      await expect(plantilla.panel, 'Se abre el panel Editar jugador').toBeVisible();
      await expect(plantilla.panel.getByRole('heading', { name: 'Editar jugador' }), 'El panel se titula Editar jugador').toBeVisible();
      const viewport = page.viewportSize();
      expect(viewport, 'Hay viewport').toBeTruthy();
      await expect.poll(async () => {
        const caja = await plantilla.panel.boundingBox();
        return caja ? caja.x : 0;
      }, { message: 'El panel queda en la mitad derecha' }).toBeGreaterThan(viewport!.width / 2);
      await expect.poll(async () => {
        const caja = await plantilla.panel.boundingBox();
        return caja ? caja.x + caja.width : 0;
      }, { message: 'El panel llega al borde derecho' }).toBeGreaterThan(viewport!.width - 24);
    });

    await test.step('guardar cambia el nombre y la posición creados', async () => {
      await plantilla.panel.getByTestId('plantillaNombre').fill(nombreNuevo);
      await plantilla.panel.getByTestId('posicionPrincipalPlantilla-delantero').click();
      await expect(
        plantilla.panel.getByTestId('posicionPrincipalPlantilla-delantero'),
        'Delantero queda elegido',
      ).toHaveAttribute('aria-pressed', 'true');
      await plantilla.panel.getByTestId('guardarPlantilla').click();
      await expect(plantilla.panel, 'El panel se cierra al guardar').toBeHidden();
      await plantilla.busqueda.fill(marca);
      await expect(plantilla.filas, 'Sigue habiendo una fila para el jugador editado').toHaveCount(1);
      await expect(plantilla.filas.getByTestId('plantilla-nombre'), 'La fila muestra el nombre nuevo').toHaveText(nombreNuevo);
      await expect(plantilla.filas.getByTestId('plantilla-posicion'), 'La fila muestra la posición nueva').toHaveAttribute('data-posicion', 'delantero');
    });
  } finally {
    for (const id of ids) await borrarFila('jugadores', id);
  }
});

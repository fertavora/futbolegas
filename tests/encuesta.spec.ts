import { expect, test } from '@playwright/test';
import { AdministracionPage } from './pageobjects/AdministracionPage';
import { EncuestaPage } from './pageobjects/EncuestaPage';
import { SuperadminEncuestaPage } from './pageobjects/SuperadminEncuestaPage';
import { irA } from './helpers/irA';

async function webDisponible(page: EncuestaPage['page']) {
  const url = `${(process.env.WEB_BASE_URL || 'http://localhost:6301').replace(/\/$/, '')}/encuesta`;
  try {
    const respuesta = await page.request.get(url, { timeout: 5000 });
    return respuesta.ok();
  } catch {
    return false;
  }
}

async function loginSuperadmin(page: EncuestaPage['page']) {
  const email = process.env.TEST_SUPERADMIN_EMAIL || 'superadmin@futbolegas.com';
  const password = process.env.TEST_SUPERADMIN_PASSWORD || 'password123';
  const administracion = new AdministracionPage(page);
  await irA(page, '/login');
  await administracion.login(email, password);
  await expect(page, 'El superadmin sale de /login').not.toHaveURL(/\/login/);
}

test('la encuesta se completa por el camino de organizador y el de solo juego', async ({ page }) => {
  // Cada corrida usa un hash de IP distinto para no chocar con el tope de 5 envíos/hora.
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': `encuesta-e2e-${Date.now()}` });
  const encuesta = new EncuestaPage(page);
  test.skip(!(await webDisponible(page)), 'La web comercial no está en marcha en el puerto 6301');

  const marcaOrg = `org-${Date.now()}`;
  const emailOrg = `encuesta-org-${Date.now()}@example.com`;
  const marcaJuego = `juego-${Date.now()}`;

  await test.step('el organizador recorre las 9 preguntas y llega a gracias', async () => {
    await encuesta.goto();
    await encuesta.isReady();
    await expect(page.getByTestId('duracionEncuesta'), 'La portada indica 2 minutos y 9 preguntas').toHaveText('2 minutos · 9 preguntas');
    await encuesta.empezarEncuesta();

    await page.getByTestId('opcionFrecuencia-cada_semana').click();
    await expect(page.getByTestId('preguntaRol'), 'Tras la frecuencia aparece el rol').toBeVisible();
    await page.getByTestId('opcionRol-organizo').click();
    await expect(page.getByTestId('preguntaTamano'), 'Tras el rol aparece el tamaño').toBeVisible();
    await page.getByTestId('opcionTamano-entre_10_15').click();
    await expect(page.getByTestId('preguntaOrganizacion'), 'Tras el tamaño aparece la organización').toBeVisible();
    await expect(encuesta.progreso, 'El organizador ve 9 preguntas').toHaveText('4 de 9');

    await page.getByTestId('chipOrganizacion-whatsapp').click();
    await page.getByTestId('chipOrganizacion-otra').click();
    await page.getByTestId('inputOtraApp').fill('App de prueba');
    await encuesta.siguiente.click();

    await page.getByTestId('chipUtil-apuntarse').click();
    await page.getByTestId('chipUtil-equipos').click();
    await encuesta.siguiente.click();

    await page.getByTestId('precioBarato-0_10').click();
    await page.getByTestId('precioCaro-20_30').click();
    await page.getByTestId('precioDemasiadoCaro-mas_50').click();
    await encuesta.siguiente.click();

    await page.getByTestId('opcionCrearia-si').click();
    await page.getByTestId('inputPorqueCrearia').fill(marcaOrg);
    await encuesta.siguiente.click();

    await page.getByTestId('inputMejoras').fill(marcaOrg);
    await encuesta.siguiente.click();

    await page.getByTestId('inputEmailEncuesta').fill(emailOrg);
    await page.getByTestId('checkConsentimientoEncuesta').check();
    await encuesta.siguiente.click();

    await expect(encuesta.gracias, 'Tras enviar aparece ¡Gracias!').toBeVisible();
    await expect(encuesta.probarDemo, 'En gracias está Probar la demo').toBeVisible();
    await expect(encuesta.compartir, 'En gracias está Compartir la encuesta').toBeVisible();
  });

  await test.step('quien solo juega salta precios y ve la pregunta del organizador', async () => {
    await encuesta.goto();
    await encuesta.isReady();
    await encuesta.empezarEncuesta();

    await page.getByTestId('opcionFrecuencia-de_vez_en_cuando').click();
    await page.getByTestId('opcionRol-juego').click();
    await page.getByTestId('opcionTamano-menos_10').click();
    await expect(encuesta.progreso, 'Quien solo juega ve 8 preguntas').toHaveText('4 de 8');

    await page.getByTestId('chipOrganizacion-excel').click();
    await encuesta.siguiente.click();
    await page.getByTestId('chipUtil-cola').click();
    await encuesta.siguiente.click();

    await expect(page.getByTestId('preguntaPagaria'), 'El salto muestra si el organizador pagaría').toBeVisible();
    await expect(page.getByTestId('preguntaPrecios'), 'No aparecen los rangos de precio').toHaveCount(0);
    await page.getByTestId('opcionPagaria-quiza').click();
    await page.getByTestId('inputPorquePagaria').fill(marcaJuego);
    await encuesta.siguiente.click();

    await encuesta.saltar.click();
    await expect(page.getByTestId('preguntaEmail'), 'Saltar en mejoras lleva al email').toBeVisible();
    await encuesta.saltar.click();

    await expect(encuesta.gracias, 'El camino de solo juego también termina en ¡Gracias!').toBeVisible();
  });

  await test.step('el superadmin ve las respuestas creadas por el test', async () => {
    await loginSuperadmin(page);
    const resultados = new SuperadminEncuestaPage(page);
    await resultados.goto();
    await resultados.isReady();
    await expect(resultados.exportar, 'Hay botón para exportar CSV').toBeVisible();
    await expect(page.getByTestId('listaMejoras'), 'La sugerencia del organizador aparece en la lista').toContainText(marcaOrg);
    await expect(page.getByTestId('listaPorquePagaria'), 'El porqué de quien solo juega aparece en la lista').toContainText(marcaJuego);
    await expect(page.getByTestId('tablaEmailsEncuesta'), 'El email del test está en la tabla').toContainText(emailOrg);
  });
});

import { expect, test, type Page } from '@playwright/test';
import { irA } from './helpers/irA';

async function sinBarraNiLogin(page: Page) {
  await expect(page.getByTestId('barraInferior'), 'Sin sesión no hay barra inferior').toHaveCount(0);
  await expect(page.getByTestId('linkInicio'), 'Sin sesión no está Inicio').toHaveCount(0);
  await expect(page.getByTestId('linkPartidos'), 'Sin sesión no está Partidos').toHaveCount(0);
  await expect(page.getByTestId('linkClasificacion'), 'Sin sesión no está Clasificación').toHaveCount(0);
  await expect(page.getByTestId('linkJugadores'), 'Sin sesión no está Plantilla').toHaveCount(0);
  await expect(page.getByTestId('linkAccesoAdmin'), 'No hay enlace visible a /login').toHaveCount(0);
}

test('sin sesión el acceso no muestra la barra inferior ni enlaces a /login', async ({ page }) => {
  await test.step('el acceso de jugadores carga sin navegación de grupo', async () => {
    await irA(page, '/acceso-jugadores');
    await expect(page.getByTestId('cuentaHeader'), 'La cabecera termina de hidratarse').toHaveAttribute(
      'data-hydrated',
      'true',
      { timeout: 30000 },
    );
    await expect(page.getByTestId('tituloAccesoJugadores'), 'Se ve el acceso de jugadores').toBeVisible();
    await sinBarraNiLogin(page);
  });

  await test.step('Entrar del menú apunta al acceso de jugadores', async () => {
    await expect(page.getByTestId('linkEntrar'), 'Con el registro abierto sigue Entrar').toBeVisible();
    await page.getByTestId('linkEntrar').click();
    await expect(page.getByTestId('botonEntrarMenu'), 'El menú ofrece Entrar').toBeVisible();
    await expect(page.getByTestId('botonEntrarMenu'), 'Entrar no lleva a /login').toHaveAttribute(
      'href',
      /\/acceso-jugadores/,
    );
  });
});

test('con el registro cerrado el acceso oculta Entrar, la barra y /login', async ({ page }) => {
  await test.step('la tarjeta cerrada no deja navegación de grupo', async () => {
    await irA(page, '/acceso-jugadores?cerrado=1');
    await expect(page.getByTestId('avisoRegistroCerrado'), 'Aparece la tarjeta de registro cerrado').toBeVisible();
    await expect(page.getByTestId('cuentaHeader'), 'La cabecera termina de hidratarse').toHaveAttribute(
      'data-hydrated',
      'true',
      { timeout: 30000 },
    );
    await expect(page.getByTestId('linkEntrar'), 'En la home cerrada sobra Entrar').toHaveCount(0);
    await expect(page.getByTestId('botonEntrarMenu'), 'Tampoco queda el Entrar del menú').toHaveCount(0);
    await sinBarraNiLogin(page);
  });
});

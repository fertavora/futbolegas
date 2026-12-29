/* eslint-disable react-hooks/rules-of-hooks */
import { test as base, } from '@playwright/test';
import { HomePage, HeaderPage, AdministracionPage } from '../pageobjects/';
import { cuentaJugadorSinAdmin } from '../helpers/cuentasJugador';
import { aplicarSesion } from '../helpers/sesionNavegador';

type myFixtures = {
  homePage: HomePage;
  headerPage: HeaderPage;
  administracionPage: AdministracionPage;
}

export const test = base.extend<myFixtures>({
  homePage: async ({ page }, use) => {
    const cuenta = cuentaJugadorSinAdmin();
    await aplicarSesion(page, cuenta.email, cuenta.password);
    const homePage = new HomePage(page);
    await homePage.goto();
    await homePage.isReady();
    await use(homePage);
  },
});


export { expect } from '@playwright/test';
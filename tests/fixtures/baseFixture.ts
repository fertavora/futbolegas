/* eslint-disable react-hooks/rules-of-hooks */
import { test as base, } from '@playwright/test';
import { HomePage, HeaderPage, AdministracionPage } from '../pageobjects/';

type myFixtures = {
  homePage: HomePage;
  headerPage: HeaderPage;
  administracionPage: AdministracionPage;
}

export const test = base.extend<myFixtures>({
  homePage: async ({ page }, use) => {
    const homePage = new HomePage(page);
    await homePage.goto();
    await homePage.isReady();
    await use(homePage);
  },
});


export { expect } from '@playwright/test';
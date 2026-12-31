import { expect, type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';

export class SuperadminPage {
  readonly page: Page;
  readonly titulo: Locator;
  readonly pagina: Locator;

  constructor(page: Page) {
    this.page = page;
    this.titulo = page.getByTestId('tituloSuperadmin');
    this.pagina = page.getByTestId('paginaSuperadmin');
  }

  async goto() {
    await irA(this.page, '/superadmin');
  }

  async isReady() {
    await expect(this.titulo, 'El superadmin ve el título del panel').toBeVisible({ timeout: 20000 });
  }
}

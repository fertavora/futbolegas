import { expect, type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';

export class SuperadminEncuestaPage {
  readonly page: Page;
  readonly titulo: Locator;
  readonly total: Locator;
  readonly exportar: Locator;
  readonly tablaEmails: Locator;

  constructor(page: Page) {
    this.page = page;
    this.titulo = page.getByTestId('tituloSuperadminEncuesta');
    this.total = page.getByTestId('valorEncuestaTotal');
    this.exportar = page.getByTestId('botonExportarCsvEncuesta');
    this.tablaEmails = page.getByTestId('tablaEmailsEncuesta');
  }

  async goto() {
    await irA(this.page, '/superadmin/encuesta');
  }

  async isReady() {
    await expect(this.titulo, 'El superadmin ve el título de resultados').toBeVisible({ timeout: 20000 });
  }
}

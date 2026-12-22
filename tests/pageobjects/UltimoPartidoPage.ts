import { type Locator, type Page } from '@playwright/test';

export class UltimoPartidoPage {
  readonly page: Page;
  readonly campo: Locator;
  readonly resultado: Locator;

  constructor(page: Page) {
    this.page = page;
    this.campo = this.page.getByTestId('campo');
    this.resultado = this.page.getByTestId('partido-card').first();
  }

}
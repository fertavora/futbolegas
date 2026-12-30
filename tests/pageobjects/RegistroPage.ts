import { expect, type Locator, type Page } from '@playwright/test';

export class RegistroPage {
  readonly page: Page;
  readonly pagina: Locator;
  readonly avisoRegistroCerrado: Locator;
  readonly tituloRegistroCerrado: Locator;
  readonly textoRegistroCerrado: Locator;
  readonly botonProbarDemo: Locator;
  readonly linkIniciarSesionRegistroCerrado: Locator;
  readonly iconoRegistroCerrado: Locator;

  constructor(page: Page) {
    this.page = page;
    this.pagina = page.getByTestId('paginaRegistro');
    this.avisoRegistroCerrado = page.getByTestId('avisoRegistroCerrado');
    this.tituloRegistroCerrado = page.getByTestId('tituloRegistroCerrado');
    this.textoRegistroCerrado = page.getByTestId('textoRegistroCerrado');
    this.botonProbarDemo = page.getByTestId('botonProbarDemo');
    this.linkIniciarSesionRegistroCerrado = page.getByTestId('linkIniciarSesionRegistroCerrado');
    this.iconoRegistroCerrado = page.getByTestId('iconoRegistroCerrado');
  }

  async goto(ruta = '/registro') {
    await this.page.goto(ruta);
    await expect(this.pagina, 'La página de registro está visible').toBeVisible();
  }
}

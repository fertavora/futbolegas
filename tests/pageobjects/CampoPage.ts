import { type Locator, type Page } from '@playwright/test';

export class CampoPage {
  readonly page: Page;
  readonly raiz: Locator;
  readonly nombre: Locator;
  readonly direccion: Locator;
  readonly copiar: Locator;
  readonly mapa: Locator;
  readonly iframe: Locator;
  readonly comoLlegar: Locator;
  readonly notas: Locator;
  readonly proximo: Locator;
  readonly sinProximo: Locator;
  readonly editar: Locator;

  constructor(page: Page) {
    this.page = page;
    this.raiz = page.getByTestId('paginaCampo');
    this.nombre = page.getByTestId('campoNombre');
    this.direccion = page.getByTestId('campoDireccion');
    this.copiar = page.getByTestId('copiarDireccionCampo');
    this.mapa = page.getByTestId('campoMapa');
    this.iframe = page.getByTestId('campoMapaIframe');
    this.comoLlegar = page.getByTestId('comoLlegarCampo');
    this.notas = page.getByTestId('campoNotas');
    this.proximo = page.getByTestId('campoProximoPartido');
    this.sinProximo = page.getByTestId('campoSinProximoPartido');
    this.editar = page.getByTestId('abrirEditarCampo');
  }

  async goto(slug: string, campoId: number) {
    await this.page.goto(`/g/${slug}/campos/${campoId}`);
  }

  async isReady() {
    await this.nombre.waitFor();
  }
}

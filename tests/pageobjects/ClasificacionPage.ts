import { type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';
import { rutaGrupo } from '../helpers/grupoPrueba';

export class ClasificacionPage {
  readonly page: Page;
  readonly jugadorRow: Locator;
  readonly clasificacionTable: Locator;
  readonly seasonSelector: Locator;
  readonly seasonOptions: Locator;
  readonly pagina: Locator;
  readonly cabecera: Locator;
  readonly titulo: Locator;
  readonly lineaPuntos: Locator;
  readonly textoPuntos: Locator;

  constructor(page: Page) {
    this.page = page;
    this.jugadorRow = this.page.getByTestId('jugadorRow');
    this.clasificacionTable = this.page.getByTestId('clasificacionTable');
    this.seasonSelector = this.page.getByTestId('season-selector');
    this.seasonOptions = this.page.getByTestId('season-option');
    this.pagina = this.page.getByTestId('pagina-clasificacion');
    this.cabecera = this.page.getByTestId('cabecera-clasificacion');
    this.titulo = this.page.getByTestId('titleClasificacion');
    this.lineaPuntos = this.page.getByTestId('lineaSistemaPuntos');
    this.textoPuntos = this.page.getByTestId('textoSistemaPuntos');
  }

  async goto() {
    await irA(this.page, rutaGrupo('/clasificacion'));
  }

  async isReady() {
    await this.clasificacionTable.waitFor({ timeout: 30000 });
  }

  // The season selector is a shadcn/Radix Select: options only exist in the
  // DOM while the popover is open, so callers must open it before reading
  // seasonOptions and close it (Escape) afterwards if they don't select one.
  async openSeasonSelector() {
    await this.seasonSelector.click();
    await this.seasonOptions.first().waitFor();
  }
}

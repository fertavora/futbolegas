import { type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';
import { rutaGrupo } from '../helpers/grupoPrueba';

export class PartidosPage {
  readonly page: Page;
  readonly seasonSelector: Locator;
  readonly seasonOptions: Locator;
  readonly heading: Locator;
  readonly partidoCardItem: Locator;
  readonly pagina: Locator;
  readonly cabecera: Locator;
  readonly rejilla: Locator;

  constructor(page: Page) {
    this.page = page;
    this.seasonSelector = this.page.getByTestId('season-selector');
    this.seasonOptions = this.page.getByTestId('season-option');
    this.heading = this.page.getByTestId('partidos-heading');
    this.partidoCardItem = this.page.getByTestId('partido-card-item');
    this.pagina = this.page.getByTestId('pagina-partidos');
    this.cabecera = this.page.getByTestId('cabecera-partidos');
    this.rejilla = this.page.getByTestId('rejilla-partidos');
  }

  async goto() {
    await irA(this.page, rutaGrupo('/partidos'));
  }

  async isReady() {
    await this.seasonSelector.waitFor({ timeout: 30000 });
  }

  // The season selector is a shadcn/Radix Select: options only exist in the
  // DOM while the popover is open, so callers must open it before reading
  // seasonOptions and close it (Escape) afterwards if they don't select one.
  async openSeasonSelector() {
    await this.seasonSelector.click();
    await this.seasonOptions.first().waitFor();
  }
}

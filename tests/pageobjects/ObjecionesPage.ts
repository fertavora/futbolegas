import { expect, type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';

export class ObjecionesPage {
  readonly page: Page;
  readonly raiz: Locator;
  readonly titulo: Locator;
  readonly contador: Locator;
  readonly tabla: Locator;
  readonly filas: Locator;
  readonly vacio: Locator;

  constructor(page: Page) {
    this.page = page;
    this.raiz = page.getByTestId('paginaObjeciones');
    this.titulo = page.getByTestId('titulo-objeciones');
    this.contador = page.getByTestId('contador-objeciones-pagina');
    this.tabla = page.getByTestId('tabla-objeciones');
    this.filas = this.tabla.getByTestId('fila-objecion');
    this.vacio = page.getByTestId('objeciones-vacio');
  }

  async goto() {
    await irA(this.page, '/administracion/objeciones');
  }

  async isReady() {
    await expect(this.titulo, 'El título de objeciones está visible').toBeVisible({ timeout: 30000 });
  }

  filaDe(jugadorId: number) {
    return this.page.locator(`[data-testid="fila-objecion"][data-objetado-id="${jugadorId}"]`);
  }
}

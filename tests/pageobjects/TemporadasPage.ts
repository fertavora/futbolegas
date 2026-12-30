import { expect, type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';

export class TemporadasPage {
  readonly page: Page;
  readonly raiz: Locator;
  readonly titulo: Locator;
  readonly lista: Locator;
  readonly nombreNueva: Locator;
  readonly abrir: Locator;
  readonly avisoSinActiva: Locator;
  readonly abrirAviso: Locator;
  readonly error: Locator;
  readonly dialogo: Locator;
  readonly confirmar: Locator;
  readonly notaSoloLectura: Locator;
  readonly botonesAbrir: Locator;

  constructor(page: Page) {
    this.page = page;
    this.raiz = page.getByTestId('paginaTemporadas');
    this.titulo = page.getByTestId('titulo-temporadas');
    this.lista = page.getByTestId('listaTemporadasAdmin');
    this.nombreNueva = page.getByTestId('nombreNuevaTemporada');
    this.abrir = page.getByTestId('abrirTemporada');
    this.avisoSinActiva = page.getByTestId('avisoSinTemporadaActiva');
    this.abrirAviso = page.getByTestId('abrirTemporadaAviso');
    this.error = page.getByTestId('temporadasError');
    this.dialogo = page.getByTestId('dialogoConfirmarTemporada');
    this.confirmar = page.getByTestId('confirmarAccionTemporada');
    this.notaSoloLectura = page.getByTestId('notaSoloLecturaTemporadas');
    this.botonesAbrir = page.getByTestId('abrirTemporada');
  }

  async goto(slug?: string) {
    await irA(this.page, slug ? `/g/${slug}/administracion/temporadas` : '/administracion/temporadas');
  }

  async isReady() {
    await expect(this.titulo, 'El título de temporadas está visible').toBeVisible({ timeout: 30000 });
    await expect(this.lista, 'La lista de temporadas está visible').toBeVisible({ timeout: 30000 });
  }
}

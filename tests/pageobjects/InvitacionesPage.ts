import { expect, type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';

export class InvitacionesPage {
  readonly page: Page;
  readonly raiz: Locator;
  readonly titulo: Locator;
  readonly bloque: Locator;
  readonly filas: Locator;
  readonly enlace: Locator;
  readonly selector: Locator;

  constructor(page: Page) {
    this.page = page;
    this.raiz = page.getByTestId('paginaInvitaciones');
    this.titulo = page.getByTestId('titulo-invitaciones');
    this.bloque = page.getByTestId('bloqueInvitacionesGrupo');
    this.filas = page.getByTestId('fila-invitacion');
    this.enlace = page.getByTestId('enlaceInvitacion');
    this.selector = page.getByTestId('selector-jugador-invitacion');
  }

  async goto() {
    await irA(this.page, '/administracion/invitaciones');
  }

  async isReady() {
    await expect(this.titulo, 'El título de invitaciones está visible').toBeVisible({ timeout: 30000 });
    await expect(this.bloque, 'El bloque del enlace del grupo está visible').toBeVisible({ timeout: 30000 });
  }

  filaDe(id: string) {
    return this.page.locator(`[data-testid="fila-invitacion"][data-invitacion-id="${id}"]`);
  }
}

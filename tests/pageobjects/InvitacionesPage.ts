import { expect, type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';

export class InvitacionesPage {
  readonly page: Page;
  readonly raiz: Locator;
  readonly titulo: Locator;
  readonly tabla: Locator;
  readonly filas: Locator;
  readonly vacio: Locator;
  readonly selector: Locator;
  readonly generar: Locator;
  readonly enlace: Locator;

  constructor(page: Page) {
    this.page = page;
    this.raiz = page.getByTestId('paginaInvitaciones');
    this.titulo = page.getByTestId('titulo-invitaciones');
    this.tabla = page.getByTestId('tabla-invitaciones');
    this.filas = page.getByTestId('fila-invitacion');
    this.vacio = page.getByTestId('invitaciones-vacio');
    this.selector = page.getByTestId('selector-jugador-invitacion');
    this.generar = page.getByTestId('generarInvitacion');
    this.enlace = page.getByTestId('enlaceInvitacion');
  }

  async goto() {
    await irA(this.page, '/administracion/invitaciones');
  }

  async isReady() {
    await expect(this.titulo, 'El título de invitaciones está visible').toBeVisible({ timeout: 30000 });
    await expect(this.generar, 'Se puede generar un enlace').toBeVisible();
  }

  filaDe(id: string) {
    return this.page.locator(`[data-testid="fila-invitacion"][data-invitacion-id="${id}"]`);
  }

  opcionJugador(jugadorId: number | 'nuevo') {
    return this.page.locator(`[data-testid="opcion-jugador-invitacion"][data-jugador-id="${jugadorId}"]`);
  }
}

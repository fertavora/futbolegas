import { expect, type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';
import { rutaGrupo } from '../helpers/grupoPrueba';

export class DashboardPage {
  readonly page: Page;
  readonly menu: Locator;
  readonly navPrincipal: Locator;
  readonly bloqueAdministracion: Locator;
  readonly linkResumen: Locator;
  readonly linkProximoPartido: Locator;
  readonly linkPartidos: Locator;
  readonly linkClasificacion: Locator;
  readonly linkPlantilla: Locator;
  readonly linkObjeciones: Locator;
  readonly linkInvitaciones: Locator;
  readonly linkTemporadas: Locator;
  readonly contadorObjeciones: Locator;
  readonly contadorInvitaciones: Locator;
  readonly cuenta: Locator;
  readonly barraInferior: Locator;

  constructor(page: Page) {
    this.page = page;
    this.menu = page.getByTestId('menuLateral');
    this.navPrincipal = this.menu.getByRole('navigation', { name: 'Principal' });
    this.bloqueAdministracion = page.getByTestId('bloqueAdministracion');
    this.linkResumen = page.getByTestId('linkResumen');
    this.linkProximoPartido = page.getByTestId('linkProximoPartidoMenu');
    this.linkPartidos = page.getByTestId('linkPartidosMenu');
    this.linkClasificacion = page.getByTestId('linkClasificacionMenu');
    this.linkPlantilla = page.getByTestId('linkPlantillaMenu');
    this.linkObjeciones = page.getByTestId('linkObjeciones');
    this.linkInvitaciones = page.getByTestId('linkInvitaciones');
    this.linkTemporadas = page.getByTestId('linkTemporadas');
    this.contadorObjeciones = page.getByTestId('contadorObjeciones');
    this.contadorInvitaciones = page.getByTestId('contadorInvitaciones');
    this.cuenta = page.getByTestId('cuentaHeader');
    this.barraInferior = page.getByTestId('linkInicio');
  }

  async goto(ruta = '/') {
    await irA(this.page, rutaGrupo(ruta));
  }

  async isReady() {
    await expect(this.menu, 'El menú lateral está visible en escritorio').toBeVisible();
    await expect(this.cuenta, 'La cuenta del header está hidratada').toHaveAttribute('data-hydrated', 'true', { timeout: 30000 });
  }
}

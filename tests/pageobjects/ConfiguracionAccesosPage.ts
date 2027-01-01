import { expect, type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';

export const ORDEN_ADMIN = ['Configuración', 'Invitaciones', 'Objeciones', 'Temporadas'] as const;

export class ConfiguracionAccesosPage {
  readonly page: Page;
  readonly tituloAdministracion: Locator;
  readonly enlacesAdministracion: Locator;
  readonly enlaceAdminConfiguracion: Locator;
  readonly selectorMovil: Locator;
  readonly selectorEscritorio: Locator;
  readonly hojaGrupos: Locator;
  readonly linkConfiguracionGrupo: Locator;
  readonly paginaConfiguracion: Locator;
  readonly tituloConfiguracion: Locator;
  readonly bloqueAdministracion: Locator;
  readonly linkConfiguracion: Locator;
  readonly cuenta: Locator;

  constructor(page: Page) {
    this.page = page;
    this.tituloAdministracion = page.getByTestId('tituloAdministracion');
    this.enlacesAdministracion = page.getByTestId('enlacesAdministracion');
    this.enlaceAdminConfiguracion = page.getByTestId('enlaceAdminConfiguracion');
    this.selectorMovil = page.getByTestId('selectorGrupoMovil');
    this.selectorEscritorio = page.getByTestId('selectorGrupoEscritorio');
    this.hojaGrupos = page.getByTestId('hojaGrupos');
    this.linkConfiguracionGrupo = page.getByTestId('linkConfiguracionGrupo');
    this.paginaConfiguracion = page.getByTestId('paginaConfiguracion');
    this.tituloConfiguracion = page.getByTestId('tituloConfiguracion');
    this.bloqueAdministracion = page.getByTestId('bloqueAdministracion');
    this.linkConfiguracion = page.getByTestId('linkConfiguracion');
    this.cuenta = page.getByTestId('cuentaHeader');
  }

  async gotoAdministracion(slug: string) {
    await irA(this.page, `/g/${slug}/administracion`);
  }

  async gotoGrupo(slug: string) {
    await irA(this.page, `/g/${slug}`);
  }

  async isReadyAdministracion() {
    await expect(this.tituloAdministracion, 'Administración termina de cargar').toBeVisible({ timeout: 20000 });
    await expect(this.cuenta, 'La cuenta del header está hidratada').toHaveAttribute('data-hydrated', 'true', { timeout: 30000 });
  }

  async isReadyGrupo() {
    await expect(this.cuenta, 'La cuenta del header está hidratada').toHaveAttribute('data-hydrated', 'true', { timeout: 30000 });
  }

  async textosEnlacesAdministracion() {
    return this.enlacesAdministracion.locator('a').allTextContents();
  }

  async idsEnlacesMenuLateral() {
    return this.bloqueAdministracion.locator('a').evaluateAll((enlaces) =>
      enlaces.map((enlace) => enlace.getAttribute('data-testid')),
    );
  }
}

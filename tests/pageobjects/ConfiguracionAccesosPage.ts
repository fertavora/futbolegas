import { expect, type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';

export const FILAS_GRUPO = [
  'filaAdminGeneral',
  'filaAdminCampo',
  'filaAdminCamisetas',
  'filaAdminPuntos',
  'filaAdminAdmins',
] as const;

export const FILAS_GESTION = [
  'filaAdminPartido',
  'filaAdminJugadores',
  'filaAdminInvitaciones',
  'filaAdminObjeciones',
  'filaAdminTemporadas',
] as const;

export class ConfiguracionAccesosPage {
  readonly page: Page;
  readonly tituloAdministracion: Locator;
  readonly selectorMovil: Locator;
  readonly selectorEscritorio: Locator;
  readonly hojaGrupos: Locator;
  readonly linkConfiguracionGrupo: Locator;
  readonly paginaAdministracion: Locator;
  readonly bloqueAdministracion: Locator;
  readonly linkAdministracion: Locator;
  readonly cuenta: Locator;
  readonly volverAdministracion: Locator;

  constructor(page: Page) {
    this.page = page;
    this.tituloAdministracion = page.getByTestId('tituloAdministracion');
    this.selectorMovil = page.getByTestId('selectorGrupoMovil');
    this.selectorEscritorio = page.getByTestId('selectorGrupoEscritorio');
    this.hojaGrupos = page.getByTestId('hojaGrupos');
    this.linkConfiguracionGrupo = page.getByTestId('linkConfiguracionGrupo');
    this.paginaAdministracion = page.getByTestId('paginaAdministracion');
    this.bloqueAdministracion = page.getByTestId('bloqueAdministracion');
    this.linkAdministracion = page.getByTestId('linkAdministracion');
    this.cuenta = page.getByTestId('cuentaHeader');
    this.volverAdministracion = page.getByTestId('volverAdministracion');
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

  async idsEnlacesMenuLateral() {
    return this.bloqueAdministracion.locator('a').evaluateAll((enlaces) =>
      enlaces.map((enlace) => enlace.getAttribute('data-testid')),
    );
  }
}

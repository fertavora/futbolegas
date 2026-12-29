import { expect, type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';
import { rutaGrupo } from '../helpers/grupoPrueba';
import { HeaderPage } from './HeaderPage';
import { UltimoPartidoPage } from './UltimoPartidoPage';
import { ClasificacionPage } from './ClasificacionPage';
import { AdministracionPage } from './AdministracionPage';
import { ProximoPartidoPage } from './ProximoPartidoPage';

export class HomePage {
  readonly page: Page;
  readonly divProximoPartido: Locator;
  readonly proximoPartidoVacio: Locator;
  readonly proximoPartidoVacioTexto: Locator;
  readonly proximoPartidoKicker: Locator;
  readonly proximoPartidoCuando: Locator;
  readonly proximoPartidoEstado: Locator;
  readonly divUltimoPartido: Locator;
  readonly divClasificacion: Locator;
  readonly header: HeaderPage;
  readonly avisoNotificacionesListo: Locator;
  readonly avisoNotificaciones: Locator;
  readonly avisoNotificacionesActivar: Locator;
  readonly avisoNotificacionesCerrar: Locator;
  
  constructor(page: Page) {
    this.page = page;
    this.header = new HeaderPage(page);
    this.divProximoPartido = this.page.getByTestId('proximoPartidoDiv');
    this.proximoPartidoVacio = this.page.getByTestId('proximoPartidoVacio');
    this.proximoPartidoVacioTexto = this.page.getByTestId('proximoPartidoVacioTexto');
    this.proximoPartidoKicker = this.page.getByTestId('proximoPartidoKicker');
    this.proximoPartidoCuando = this.page.getByTestId('proximoPartidoCuando');
    this.proximoPartidoEstado = this.page.getByTestId('proximoPartidoEstado');
    this.divUltimoPartido = this.page.getByTestId('ultimoPartidoDiv');
    this.divClasificacion = this.page.getByTestId('clasificacionDiv');
    this.avisoNotificacionesListo = this.page.getByTestId('avisoNotificacionesListo');
    this.avisoNotificaciones = this.page.getByTestId('avisoNotificaciones');
    this.avisoNotificacionesActivar = this.page.getByTestId('avisoNotificacionesActivar');
    this.avisoNotificacionesCerrar = this.page.getByTestId('avisoNotificacionesCerrar');
  }

  async goto() {
    await irA(this.page, rutaGrupo('/'));
  }

  async isReady() {
    await expect(this.divUltimoPartido).toBeVisible({ timeout: 30000 });
    await expect(this.divClasificacion).toBeVisible({ timeout: 30000 });
    await this.header.waitForCuenta();
  }

  async clickUltimoPartido(): Promise<UltimoPartidoPage> {
    await this.divUltimoPartido.click();
    return new UltimoPartidoPage(this.page);
  }

  async clickClasificacion(): Promise<ClasificacionPage> {
    await this.divClasificacion.click({ force: true });
    return new ClasificacionPage(this.page);
  }

  async gotoAdministracion(): Promise<AdministracionPage> {
    const userField = this.page.getByTestId('userField');
    await irA(this.page, '/login');
    await userField.waitFor({ timeout: 30000 });
    return new AdministracionPage(this.page);
  }

  async clickProximoPartido(): Promise<ProximoPartidoPage> {
    await this.divProximoPartido.click();
    return new ProximoPartidoPage(this.page);
  }
}

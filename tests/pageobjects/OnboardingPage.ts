import { expect, type Locator, type Page } from '@playwright/test';

export class OnboardingPage {
  readonly page: Page;
  readonly tituloRegistro: Locator;
  readonly registroEmail: Locator;
  readonly registroPassword: Locator;
  readonly botonRegistrarse: Locator;
  readonly tituloCompletar: Locator;
  readonly completarNombre: Locator;
  readonly botonGuardarFicha: Locator;
  readonly tituloUnirme: Locator;
  readonly horarioUnirme: Locator;
  readonly botonRegistroUnirme: Locator;
  readonly tituloMisGrupos: Locator;
  readonly vacio: Locator;
  readonly crearGrupoVacio: Locator;
  readonly tengoCodigo: Locator;
  readonly tituloCrearGrupo: Locator;
  readonly nombreGrupo: Locator;
  readonly pasoSiguiente: Locator;
  readonly crearGrupo: Locator;
  readonly enlaceInvitacion: Locator;
  readonly irAlGrupo: Locator;
  readonly tituloConfig: Locator;
  readonly paginaConfig: Locator;
  readonly inputCodigo: Locator;
  readonly botonUnirmeCodigo: Locator;
  readonly linkConfiguracion: Locator;

  constructor(page: Page) {
    this.page = page;
    this.tituloRegistro = page.getByTestId('tituloRegistro');
    this.registroEmail = page.getByTestId('registroEmail');
    this.registroPassword = page.getByTestId('registroPassword');
    this.botonRegistrarse = page.getByTestId('buttonRegistrarse');
    this.tituloCompletar = page.getByTestId('tituloCompletarPerfil');
    this.completarNombre = page.getByTestId('completarNombre');
    this.botonGuardarFicha = page.getByTestId('buttonGuardarFicha');
    this.tituloUnirme = page.getByTestId('tituloUnirme');
    this.horarioUnirme = page.getByTestId('horarioUnirme');
    this.botonRegistroUnirme = page.getByTestId('botonRegistroUnirme');
    this.tituloMisGrupos = page.getByTestId('tituloMisGrupos');
    this.vacio = page.getByTestId('misGruposVacio');
    this.crearGrupoVacio = page.getByTestId('botonCrearGrupoVacio');
    this.tengoCodigo = page.getByTestId('botonTengoCodigo');
    this.tituloCrearGrupo = page.getByTestId('tituloCrearGrupo');
    this.nombreGrupo = page.getByTestId('nombreGrupo');
    this.pasoSiguiente = page.getByTestId('botonPasoSiguiente');
    this.crearGrupo = page.getByTestId('botonCrearGrupo');
    this.enlaceInvitacion = page.getByTestId('enlaceInvitacionGrupo');
    this.irAlGrupo = page.getByTestId('botonIrAlGrupo');
    this.tituloConfig = page.getByTestId('tituloConfiguracion');
    this.paginaConfig = page.getByTestId('paginaConfiguracion');
    this.inputCodigo = page.getByTestId('inputCodigoGrupo');
    this.botonUnirmeCodigo = page.getByTestId('botonUnirmeCodigo');
    this.linkConfiguracion = page.getByTestId('linkConfiguracion');
  }

  async gotoRegistro() {
    await this.page.goto('/registro');
    await expect(this.tituloRegistro, 'El registro está visible').toBeVisible();
  }
}

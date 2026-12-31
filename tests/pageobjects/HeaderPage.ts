import { expect, type Locator, type Page } from "@playwright/test";

export class HeaderPage {
  readonly page: Page;
  readonly logoLink: Locator;
  readonly linkMiPerfil: Locator;
  readonly linkJugadores: Locator;
  readonly cuenta: Locator;
  readonly linkEntrar: Locator;
  readonly botonEntrarMenu: Locator;
  readonly textoSinSesion: Locator;
  readonly botonCuenta: Locator;
  readonly fotoCuenta: Locator;
  readonly menuCuenta: Locator;
  readonly menuReglas: Locator;
  readonly menuMiPerfil: Locator;
  readonly menuAdministracion: Locator;
  readonly menuSuperadmin: Locator;
  readonly menuCerrarSesion: Locator;
  readonly cabeceraSuperadmin: Locator;
  readonly enlaceCabeceraEncuesta: Locator;
  readonly enlaceVolverApp: Locator;
  readonly selectorTema: Locator;
  readonly confirmacionCerrarSesion: Locator;
  readonly buttonCancelarCerrarSesion: Locator;
  readonly buttonConfirmarCerrarSesion: Locator;
  readonly menuNotificaciones: Locator;
  readonly estadoNotificaciones: Locator;
  readonly panelNotificaciones: Locator;
  readonly tituloPanelNotificaciones: Locator;
  readonly buttonActivarNotificaciones: Locator;
  readonly buttonDesactivarNotificaciones: Locator;
  readonly buttonNotificacionPrueba: Locator;
  readonly notaNotificacionPrueba: Locator;
  readonly errorNotificacionPrueba: Locator;
  readonly iconoCompartir: Locator;
  readonly instruccionesIosSafari: Locator;
  readonly instruccionesIosOtros: Locator;
  readonly instruccionesNavegadorIntegrado: Locator;
  readonly instruccionesPermisoDenegado: Locator;
  readonly notificacionesSinConfigurar: Locator;

  constructor(page: Page) {
    this.page = page;
    this.logoLink = this.page.getByTestId('logoLink').filter({ visible: true });
    this.linkJugadores = this.page.getByTestId('linkJugadores');
    this.cuenta = this.page.getByTestId('cuentaHeader');
    this.linkEntrar = this.page.getByTestId('linkEntrar');
    this.botonEntrarMenu = this.page.getByTestId('botonEntrarMenu');
    this.textoSinSesion = this.page.getByTestId('textoSinSesion');
    this.botonCuenta = this.page.getByTestId('botonCuenta');
    this.fotoCuenta = this.page.getByTestId('fotoCuentaHeader');
    this.menuCuenta = this.page.getByTestId('menuCuenta');
    this.menuReglas = this.page.getByTestId('menuReglas');
    this.menuMiPerfil = this.page.getByTestId('menuMiPerfil');
    this.linkMiPerfil = this.menuMiPerfil;
    this.menuAdministracion = this.page.getByTestId('menuAdministracion');
    this.menuSuperadmin = this.page.getByTestId('menuSuperadmin');
    this.menuCerrarSesion = this.page.getByTestId('menuCerrarSesion');
    this.cabeceraSuperadmin = this.page.getByTestId('cabeceraSuperadmin');
    this.enlaceCabeceraEncuesta = this.page.getByTestId('enlaceCabeceraEncuesta');
    this.enlaceVolverApp = this.page.getByTestId('enlaceVolverApp');
    this.selectorTema = this.page.getByTestId('selectorTema');
    this.confirmacionCerrarSesion = this.page.getByTestId('confirmacionCerrarSesion');
    this.buttonCancelarCerrarSesion = this.page.getByTestId('buttonCancelarCerrarSesion');
    this.buttonConfirmarCerrarSesion = this.page.getByTestId('buttonConfirmarCerrarSesion');
    this.menuNotificaciones = this.page.getByTestId('menuNotificaciones');
    this.estadoNotificaciones = this.page.getByTestId('estadoNotificaciones');
    this.panelNotificaciones = this.page.getByTestId('panelNotificaciones');
    this.tituloPanelNotificaciones = this.page.getByTestId('tituloPanelNotificaciones');
    this.buttonActivarNotificaciones = this.page.getByTestId('buttonActivarNotificaciones');
    this.buttonDesactivarNotificaciones = this.page.getByTestId('buttonDesactivarNotificaciones');
    this.buttonNotificacionPrueba = this.page.getByTestId('buttonNotificacionPrueba');
    this.notaNotificacionPrueba = this.page.getByTestId('notaNotificacionPrueba');
    this.errorNotificacionPrueba = this.page.getByTestId('errorNotificacionPrueba');
    this.iconoCompartir = this.page.getByTestId('iconoCompartir');
    this.instruccionesIosSafari = this.page.getByTestId('instruccionesIosSafari');
    this.instruccionesIosOtros = this.page.getByTestId('instruccionesIosOtros');
    this.instruccionesNavegadorIntegrado = this.page.getByTestId('instruccionesNavegadorIntegrado');
    this.instruccionesPermisoDenegado = this.page.getByTestId('instruccionesPermisoDenegado');
    this.notificacionesSinConfigurar = this.page.getByTestId('notificacionesSinConfigurar');
  }

  async waitForCuenta() {
    await expect(this.cuenta, 'La cuenta del header debe estar hidratada antes de pulsar').toHaveAttribute('data-hydrated', 'true', { timeout: 30000 });
  }

  private async esperarMenuQuieto() {
    await this.menuCuenta.evaluate((nodo) => Promise.all(
      nodo.getAnimations().map((animacion) => animacion.finished.catch(() => undefined)),
    ));
  }

  async abrirMenu() {
    await this.waitForCuenta();
    await expect(async () => {
      if (await this.botonCuenta.getAttribute('aria-expanded') !== 'true') {
        await this.botonCuenta.click();
      }
      await expect(this.menuCuenta, 'El menú de la cuenta está abierto').toBeVisible({ timeout: 3000 });
      await expect(this.botonCuenta, 'El botón queda expandido').toHaveAttribute('aria-expanded', 'true', { timeout: 3000 });
      await this.esperarMenuQuieto();
    }).toPass({ timeout: 15000 });
  }

  async irAAccesoDesdeMenu() {
    await this.linkEntrar.click();
    await expect(this.botonEntrarMenu, 'El menú ofrece el botón Entrar').toBeVisible();
    await this.esperarMenuQuieto();
    await this.botonEntrarMenu.click();
  }
}

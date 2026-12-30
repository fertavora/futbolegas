import { expect, type Locator, type Page } from '@playwright/test';
import { fillControlado } from '../helpers/fillControlado';

export class AccesoJugadoresPage {
  readonly page: Page;
  readonly titulo: Locator;
  readonly subtitulo: Locator;
  readonly botonGoogle: Locator;
  readonly notaPrimeraVez: Locator;
  readonly escudo: Locator;
  readonly formPrueba: Locator;
  readonly selectCuenta: Locator;
  readonly inputEmail: Locator;
  readonly inputPassword: Locator;
  readonly buttonEntrar: Locator;
  readonly error: Locator;
  readonly avisoCerrado: Locator;

  constructor(page: Page) {
    this.page = page;
    this.titulo = page.getByTestId('tituloAccesoJugadores');
    this.subtitulo = page.getByTestId('subtituloAccesoJugadores');
    this.botonGoogle = page.getByTestId('botonContinuarGoogle');
    this.notaPrimeraVez = page.getByTestId('notaPrimeraVez');
    this.escudo = page.getByTestId('escudoFutbolegas');
    this.formPrueba = page.getByTestId('accesoPruebaForm');
    this.selectCuenta = page.getByTestId('selectCuentaPrueba');
    this.inputEmail = page.getByTestId('inputEmailPrueba');
    this.inputPassword = page.getByTestId('inputPasswordPrueba');
    this.buttonEntrar = page.getByTestId('buttonEntrarPrueba');
    this.error = page.getByTestId('accesoError');
    this.avisoCerrado = page.getByTestId('avisoRegistroCerrado');
  }

  async goto(ruta = '/acceso-jugadores') {
    await this.page.goto(ruta);
    await this.waitForInteractive();
  }

  async waitForInteractive() {
    const tituloAbierto = this.titulo.or(this.page.getByTestId('tituloRechazo'));
    const cerrado = this.page.getByTestId('accesoRegistroCerrado');
    await expect(
      tituloAbierto.or(cerrado),
      'El acceso de jugadores debe estar hidratado antes de escribir',
    ).toHaveAttribute('data-hydrated', 'true', { timeout: 30000 });
  }

  async entrar(email: string, password: string) {
    await expect(this.formPrueba, 'El formulario de prueba debe estar hidratado').toHaveAttribute('data-hydrated', 'true', { timeout: 30000 });
    await fillControlado(this.inputEmail, email);
    await fillControlado(this.inputPassword, password);
    await this.buttonEntrar.click();
  }
}

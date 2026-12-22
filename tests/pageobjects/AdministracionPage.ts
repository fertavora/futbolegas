import { expect, type Locator, type Page } from "@playwright/test";
import { fillControlado } from "../helpers/fillControlado";

export class AdministracionPage {
  readonly page: Page;
  readonly formLogin: Locator;
  readonly inputUser: Locator;
  readonly inputPassword: Locator;
  readonly buttonLogin: Locator;
  readonly buttonTogglePassword: Locator;

  readonly tabPartido: Locator;
  readonly tabPlantilla: Locator;
  readonly inputNuevoJugadorNombre: Locator;
  readonly inputNuevoJugadorDorsal: Locator;
  readonly buttonGuardarNuevoJugador: Locator;
  readonly inputBuscarJugador: Locator;
  readonly nombresJugador: Locator;
  readonly inputNombreEdicion: Locator;
  readonly inputDorsalEdicion: Locator;
  readonly buttonGuardarJugador: Locator;
  readonly buttonInvitacionGenerica: Locator;
  readonly enlaceInvitacion: Locator;

  readonly buttonDatePickerTrigger: Locator;
  readonly inputDatePickerTime: Locator;
  readonly buttonAgregarPartido: Locator;
  readonly buttonCambiarFecha: Locator;
  readonly buttonGuardarCambioFecha: Locator;
  readonly proximoPartidoFecha: Locator;
  readonly proximoPartidoHora: Locator;

  constructor(page: Page) {
    this.page = page;
    this.formLogin = this.page.getByTestId('loginForm');
    this.inputUser = this.page.getByTestId('userField');
    this.inputPassword = this.page.getByTestId('passwordField');
    this.buttonLogin = this.page.getByTestId('buttonLogIn');
    this.buttonTogglePassword = this.page.getByTestId('togglePasswordVisibility');

    this.tabPartido = this.page.getByTestId('tabPartido');
    this.tabPlantilla = this.page.getByTestId('tabPlantilla');
    this.inputNuevoJugadorNombre = this.page.getByTestId('nuevoJugadorNombre');
    this.inputNuevoJugadorDorsal = this.page.getByTestId('nuevoJugadorDorsal');
    this.buttonGuardarNuevoJugador = this.page.getByTestId('anadirJugador');
    this.inputBuscarJugador = this.page.getByTestId('buscarJugadorAdmin');
    this.nombresJugador = this.page.getByTestId('nombreJugadorAdmin');
    this.inputNombreEdicion = this.page.getByTestId('inputNombreEdicion');
    this.inputDorsalEdicion = this.page.getByTestId('inputDorsalEdicion');
    this.buttonGuardarJugador = this.page.getByTestId('guardarJugadorEdicion');
    this.buttonInvitacionGenerica = this.page.getByTestId('generarInvitacionGenerica');
    this.enlaceInvitacion = this.page.getByTestId('enlaceInvitacion');

    this.buttonDatePickerTrigger = this.page.getByTestId('datePickerTrigger');
    this.inputDatePickerTime = this.page.getByTestId('datePickerTime');
    this.buttonAgregarPartido = this.page.getByTestId('agregarPartido');
    this.buttonCambiarFecha = this.page.getByTestId('cambiarFechaPartido');
    this.buttonGuardarCambioFecha = this.page.getByTestId('guardarCambioFecha');
    this.proximoPartidoFecha = this.page.getByTestId('proximoPartidoFecha');
    this.proximoPartidoHora = this.page.getByTestId('proximoPartidoHora');
  }

  async goto() {
    await this.page.goto('/login');
    await this.waitForInteractive();
  }

  // El HTML llega antes de que React hidrate los inputs controlados. Escribir
  // en ese hueco deja el valor en el DOM y el primer re-render lo vacía.
  async waitForInteractive() {
    await expect(
      this.formLogin,
      'El formulario de login debe estar hidratado antes de escribir',
    ).toHaveAttribute('data-hydrated', 'true', { timeout: 30000 });
  }

  async login(user: string, password: string) {
    await this.waitForInteractive();
    await fillControlado(this.inputUser, user);
    await fillControlado(this.inputPassword, password);
    await this.buttonLogin.click();
  }

  async agregarNuevoJugador(nombre: string, dorsal: number) {
    await fillControlado(this.inputNuevoJugadorNombre, nombre);
    await fillControlado(this.inputNuevoJugadorDorsal, dorsal.toString());
    await this.buttonGuardarNuevoJugador.click();
  }

  async crearPartido(dia: number, hora: string) {
    await this.buttonDatePickerTrigger.click();
    // Navigate to next month if the target day has already passed this month.
    if (new Date().getDate() >= dia) {
      await this.page.getByRole('button', { name: 'Go to next month' }).click();
    }
    await this.page.getByRole('gridcell', { name: String(dia), exact: true }).first().click();
    await fillControlado(this.inputDatePickerTime, hora);
    // Click the page heading to close the Radix Popover — more stable than Escape,
    // which can interfere with focus traps in some environments.
    await this.page.getByTestId('titleProximoPartido').click();
    await this.buttonAgregarPartido.click();
  }

  async cambiarHora(dia: number, hora: string) {
    await this.buttonCambiarFecha.click();
    await this.buttonDatePickerTrigger.click();
    if (new Date().getDate() >= dia) {
      await this.page.getByRole('button', { name: 'Go to next month' }).click();
    }
    await this.page.getByRole('gridcell', { name: String(dia), exact: true }).first().click();
    await fillControlado(this.inputDatePickerTime, hora);
    // En el iPhone el calendario tapa el título. Escape cierra el popover
    // sin pulsar un punto que el grid está interceptando.
    await this.page.keyboard.press('Escape');
    await expect(this.page.getByRole('grid'), 'El calendario se cierra antes de guardar').toBeHidden();
    await this.buttonGuardarCambioFecha.click();
  }
}

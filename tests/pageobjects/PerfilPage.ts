import { type Locator, type Page } from '@playwright/test';

export class PerfilPage {
  readonly page: Page;
  readonly titulo: Locator;
  readonly nombre: Locator;
  readonly dorsal: Locator;
  readonly selectPosicionPrincipal: Locator;
  readonly selectPosicionAlternativa: Locator;
  readonly selectNivel: Locator;
  readonly nivelSoloLectura: Locator;
  readonly notaNivel: Locator;
  readonly buttonGuardar: Locator;
  readonly bannerPosicion: Locator;
  readonly foto: Locator;
  readonly botonFoto: Locator;
  readonly inputFoto: Locator;
  readonly botonCambiarFoto: Locator;
  readonly botonQuitarFoto: Locator;
  readonly confirmacionQuitar: Locator;
  readonly botonCancelarQuitar: Locator;
  readonly botonConfirmarQuitar: Locator;
  readonly dialogoRecorte: Locator;
  readonly zoomRecorte: Locator;
  readonly botonUsarFoto: Locator;
  readonly botonCancelarRecorte: Locator;

  constructor(page: Page) {
    this.page = page;
    this.titulo = page.getByTestId('tituloMiPerfil');
    this.nombre = page.getByTestId('perfilNombre');
    this.dorsal = page.getByTestId('perfilDorsal');
    this.selectPosicionPrincipal = page.getByTestId('selectPosicionPrincipal');
    this.selectPosicionAlternativa = page.getByTestId('selectPosicionAlternativa');
    this.selectNivel = page.getByTestId('selectNivel');
    this.nivelSoloLectura = page.getByTestId('nivelSoloLectura');
    this.notaNivel = page.getByTestId('notaNivelAdmin');
    this.buttonGuardar = page.getByTestId('buttonGuardarPerfil');
    this.bannerPosicion = page.getByTestId('bannerPosicionPrincipal');
    const cambiarFoto = page.getByRole('button', { name: 'Cambiar foto', exact: true });
    this.botonFoto = cambiarFoto.filter({ has: page.locator('img') });
    this.foto = this.botonFoto.locator('img');
    this.botonCambiarFoto = cambiarFoto.filter({ has: page.locator('svg') });
    this.inputFoto = page.getByLabel('Cambiar foto de perfil');
    this.botonQuitarFoto = page.getByRole('button', { name: 'Quitar foto', exact: true });
    this.confirmacionQuitar = page.getByRole('group', { name: '¿Quitar tu foto?' });
    this.botonCancelarQuitar = this.confirmacionQuitar.getByRole('button', { name: 'Cancelar', exact: true });
    this.botonConfirmarQuitar = this.confirmacionQuitar.getByRole('button', { name: 'Quitar', exact: true });
    this.dialogoRecorte = page.getByRole('dialog', { name: 'Encuadrar foto' });
    this.zoomRecorte = this.dialogoRecorte.getByRole('slider', { name: 'Zoom' });
    this.botonUsarFoto = this.dialogoRecorte.getByRole('button', { name: 'Usar foto' });
    this.botonCancelarRecorte = this.dialogoRecorte.getByRole('button', { name: 'Cancelar', exact: true });
  }

  async isReady() {
    await this.titulo.waitFor();
    await this.nombre.waitFor();
  }
}

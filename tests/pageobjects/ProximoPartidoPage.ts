import { expect, type Locator, type Page } from "@playwright/test";

export class ProximoPartidoPage {
  readonly page: Page;
  readonly fecha: Locator;
  readonly hora: Locator;
  readonly ficha: Locator;
  readonly vacio: Locator;
  readonly vacioTexto: Locator;
  readonly crearPartido: Locator;
  readonly listas: Locator;
  readonly resumenTitulares: Locator;
  readonly raiz: Locator;
  readonly buttonEditarFecha: Locator;
  readonly buttonArmarEquipos: Locator;
  readonly inputEditTime: Locator;
  readonly buttonGuardarFecha: Locator;
  readonly buttonAgregarJugador: Locator;
  readonly jugadorSearchInput: Locator;
  readonly jugadorOptions: Locator;
  readonly buttonConfirmarAgregarJugador: Locator;
  readonly buttonCerrarAgregarJugador: Locator;
  readonly notaCupoAlta: Locator;
  readonly bannerConfirmarTitular: Locator;
  readonly buttonConfirmarTitular: Locator;
  readonly buttonNoPuedoJugar: Locator;
  readonly rejilla: Locator;
  readonly columnaInscripciones: Locator;
  readonly columnaCancha: Locator;
  readonly avisoSinArmar: Locator;
  readonly equiposArmados: Locator;

  constructor(page: Page) {
    this.page = page;
    this.fecha = this.page.getByTestId('proximoPartidoFecha');
    this.hora = this.page.getByTestId('proximoPartidoHora');
    this.ficha = this.page.getByTestId('proximo-partido-ficha');
    this.vacio = this.page.getByTestId('proximoPartidoVacio');
    this.vacioTexto = this.page.getByTestId('proximoPartidoVacioTexto');
    this.crearPartido = this.page.getByTestId('crear-partido-resumen');
    this.listas = this.page.getByTestId('inscripcion-listas');
    this.resumenTitulares = this.page.getByTestId('resumen-titulares');
    this.raiz = this.page.getByTestId('proximo-partido');
    this.buttonEditarFecha = this.page.getByTestId('editarPartidoFecha');
    this.buttonArmarEquipos = this.page.getByTestId('armarEquiposProximoPartido');
    this.inputEditTime = this.page.getByTestId('editPartidoTime');
    this.buttonGuardarFecha = this.page.getByTestId('guardarPartidoFecha');
    this.buttonAgregarJugador = this.page.getByTestId('agregarJugadorPartido');
    this.jugadorSearchInput = this.page.getByTestId('jugadorSearchInput');
    this.jugadorOptions = this.page.getByTestId('jugadorOption');
    this.buttonConfirmarAgregarJugador = this.page.getByTestId('confirmarAgregarJugador');
    this.buttonCerrarAgregarJugador = this.page.getByTestId('cerrarAgregarJugador');
    this.notaCupoAlta = this.page.getByTestId('nota-cupo-alta');
    this.bannerConfirmarTitular = this.page.getByTestId('confirmar-titular-banner');
    this.buttonConfirmarTitular = this.page.getByTestId('confirmar-titular');
    this.buttonNoPuedoJugar = this.page.getByTestId('no-puedo-jugar');
    this.rejilla = this.page.getByTestId('rejilla-proximo');
    this.columnaInscripciones = this.page.getByTestId('columna-inscripciones');
    this.columnaCancha = this.page.getByTestId('columna-cancha');
    this.avisoSinArmar = this.page.getByTestId('aviso-equipos-sin-armar');
    this.equiposArmados = this.page.getByTestId('equipos-armados');
  }

  filaEn(lista: string, jugadorId: number): Locator {
    return this.page.locator(`[data-testid="${lista}"] [data-testid="fila-inscripcion"][data-jugador-id="${jugadorId}"]`);
  }

  promoverTitular(jugadorId: number): Locator {
    return this.filaEn('lista-suplentes', jugadorId).getByTestId('promover-titular');
  }

  marcaAConfirmar(jugadorId: number): Locator {
    return this.filaEn('lista-titulares', jugadorId).getByTestId('marca-a-confirmar');
  }

  estadoAlta(estado: 'titular' | 'suplente' | 'baja'): Locator {
    return this.page.getByTestId(`alta-estado-${estado}`);
  }

  async goto() {
    await this.page.goto('/g/ex-compis-uni/proximoPartido', { waitUntil: 'commit' });
  }

  async esperarSesion() {
    await expect(this.raiz, 'La sesión de próximo partido termina de resolverse').toHaveAttribute('data-auth-resuelta', 'true');
  }

  async editarHora(hora: string) {
    await this.buttonEditarFecha.click();
    await this.inputEditTime.fill(hora);
    await this.buttonGuardarFecha.click();
  }

  // Opens the "agregar jugador" dialog, where the search input is available immediately.
  async abrirBuscadorDeJugadores() {
    await this.buttonAgregarJugador.click();
    await this.jugadorSearchInput.waitFor();
  }

  // Searches by name, selects the first matching option and confirms the dialog.
  // Returns the exact player name that was selected.
  async agregarJugadorPorBusqueda(
    query: string,
    estado: 'titular' | 'suplente' | 'baja' = 'titular',
  ): Promise<string> {
    await this.abrirBuscadorDeJugadores();
    await this.jugadorSearchInput.fill(query);
    const option = this.jugadorOptions.first();
    await option.waitFor();
    const nombre = (await option.innerText()).trim();
    await option.click();
    await this.estadoAlta(estado).click();
    await this.buttonConfirmarAgregarJugador.click();
    return nombre;
  }
}

import { type Locator, type Page } from '@playwright/test';

export class PartidoDetallePage {
  readonly page: Page;
  readonly campo: Locator;
  readonly jugadoresCampo: Locator;
  readonly mitades: Locator;
  readonly marcador: Locator;
  readonly goles1: Locator;
  readonly goles2: Locator;
  readonly inscripcion: Locator;
  readonly listas: Locator;
  readonly barra: Locator;
  readonly etiqueta: Locator;
  readonly encabezado: Locator;
  readonly resumenTitulares: Locator;
  readonly abrirGuardar: Locator;
  readonly golesEquipo1: Locator;
  readonly golesEquipo2: Locator;
  readonly guardar: Locator;

  constructor(page: Page) {
    this.page = page;
    this.campo = page.getByTestId('campo');
    this.jugadoresCampo = this.campo.getByTestId('jugador-campo');
    this.mitades = this.campo.getByTestId('campo-mitad');
    this.marcador = page.getByTestId('marcador-partido');
    this.goles1 = page.getByTestId('marcador-goles1');
    this.goles2 = page.getByTestId('marcador-goles2');
    this.inscripcion = page.getByTestId('inscripcion-partido');
    this.listas = page.getByTestId('inscripcion-listas');
    this.barra = page.getByTestId('barra-cupo');
    this.etiqueta = page.getByTestId('etiqueta-inscripcion');
    this.encabezado = page.getByTestId('encabezado-partido');
    this.resumenTitulares = page.getByTestId('resumen-titulares');
    this.abrirGuardar = page.getByTestId('abrir-guardar-resultado');
    this.golesEquipo1 = page.getByTestId('equipo1-goles-input');
    this.golesEquipo2 = page.getByTestId('equipo2-goles-input');
    this.guardar = page.getByTestId('guardar-resultado-button');
  }

  async goto(partidoId: number) {
    await this.page.goto(`/partidoDetalle/${partidoId}`);
  }

  async isReady() {
    await this.campo.waitFor();
  }

  async esperarDetalle() {
    await this.page.getByTestId('partido-detalle').waitFor();
  }
}

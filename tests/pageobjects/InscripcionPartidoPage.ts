import { expect, type Locator, type Page } from '@playwright/test';

export class InscripcionPartidoPage {
  readonly page: Page;
  readonly bloque: Locator;
  readonly etiqueta: Locator;
  readonly tuEstado: Locator;
  readonly titular: Locator;
  readonly suplente: Locator;
  readonly baja: Locator;
  readonly notaCupo: Locator;
  readonly avisoPlaza: Locator;
  readonly apuntarmeSuplente: Locator;
  readonly panelBaja: Locator;
  readonly confirmarBaja: Locator;
  readonly seguirTitular: Locator;
  readonly soloLectura: Locator;
  readonly entrar: Locator;
  readonly resumenTitulares: Locator;
  readonly resumenSuplentes: Locator;
  readonly resumenBajas: Locator;
  readonly listaTitulares: Locator;
  readonly listaSuplentes: Locator;
  readonly verBajas: Locator;
  readonly listaBajas: Locator;
  readonly barra: Locator;

  constructor(page: Page) {
    this.page = page;
    this.bloque = page.getByTestId('inscripcion-partido');
    this.etiqueta = page.getByTestId('etiqueta-inscripcion');
    this.tuEstado = page.getByTestId('tu-estado');
    this.titular = page.getByTestId('estado-titular');
    this.suplente = page.getByTestId('estado-suplente');
    this.baja = page.getByTestId('estado-baja');
    this.notaCupo = page.getByTestId('nota-cupo-lleno');
    this.avisoPlaza = page.getByTestId('aviso-ultima-plaza');
    this.apuntarmeSuplente = page.getByTestId('apuntarme-suplente');
    this.panelBaja = page.getByTestId('confirmar-baja-panel');
    this.confirmarBaja = page.getByTestId('confirmar-baja');
    this.seguirTitular = page.getByTestId('seguir-titular');
    this.soloLectura = page.getByTestId('estado-solo-lectura');
    this.entrar = page.getByTestId('entrar-para-apuntarte');
    this.resumenTitulares = page.getByTestId('resumen-titulares');
    this.resumenSuplentes = page.getByTestId('resumen-suplentes');
    this.resumenBajas = page.getByTestId('resumen-bajas');
    this.listaTitulares = page.getByTestId('lista-titulares');
    this.listaSuplentes = page.getByTestId('lista-suplentes');
    this.verBajas = page.getByTestId('ver-bajas');
    this.listaBajas = page.getByTestId('lista-bajas');
    this.barra = page.getByTestId('barra-cupo');
  }

  async gotoDetalle(partidoId: number) {
    await this.page.goto(`/partidoDetalle/${partidoId}`);
    await this.listo();
  }

  async listo() {
    await expect(this.bloque, 'La inscripción termina de resolver la sesión').toHaveAttribute('data-sesion-lista', 'true', { timeout: 30000 });
  }

  filaPropia(lista: Locator): Locator {
    return lista.locator('[data-testid="fila-inscripcion"][data-tu="true"]');
  }
}

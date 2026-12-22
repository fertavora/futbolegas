import { type Locator, type Page } from "@playwright/test";

export class ArmarEquiposPage {
  readonly page: Page;
  readonly heading: Locator;
  readonly countDisponibles: Locator;
  readonly playerRows: Locator;
  readonly buttonReset: Locator;
  readonly buttonConfirm: Locator;
  readonly buttonGenerar: Locator;
  readonly buttonOtra: Locator;
  readonly contadorPropuesta: Locator;
  readonly buttonAnterior: Locator;
  readonly buttonSiguiente: Locator;
  readonly avisoCupo: Locator;
  readonly equilibrio: Locator;
  readonly porque: Locator;
  readonly notas: Locator;
  readonly avisoHistorial: Locator;
  readonly dialogReemplazar: Locator;
  readonly buttonReemplazar: Locator;
  readonly buttonCancelarReemplazo: Locator;
  readonly avisoPendientes: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = this.page.getByTestId('armar-equipos-heading');
    this.countDisponibles = this.page.getByTestId('armar-equipos-count-disponibles');
    this.playerRows = this.page.getByTestId('armar-equipos-player-row');
    this.buttonReset = this.page.getByTestId('armar-equipos-reset-button');
    this.buttonConfirm = this.page.getByTestId('armar-equipos-confirm-button');
    this.buttonGenerar = this.page.getByTestId('armar-equipos-generar-button');
    this.buttonOtra = this.page.getByTestId('armar-equipos-otra-propuesta-button');
    this.contadorPropuesta = this.page.getByTestId('armar-equipos-propuesta-contador');
    this.buttonAnterior = this.page.getByTestId('armar-equipos-propuesta-anterior');
    this.buttonSiguiente = this.page.getByTestId('armar-equipos-propuesta-siguiente');
    this.avisoCupo = this.page.getByTestId('armar-equipos-aviso-cupo');
    this.equilibrio = this.page.getByTestId('armar-equipos-equilibrio');
    this.porque = this.page.getByTestId('armar-equipos-porque');
    this.notas = this.page.getByTestId('armar-equipos-nota');
    this.avisoHistorial = this.page.getByTestId('armar-equipos-aviso-historial');
    this.dialogReemplazar = this.page.getByTestId('armar-equipos-reemplazar');
    this.buttonReemplazar = this.page.getByTestId('armar-equipos-reemplazar-confirmar');
    this.buttonCancelarReemplazo = this.page.getByTestId('armar-equipos-reemplazar-cancelar');
    this.avisoPendientes = this.page.getByTestId('armar-equipos-pendientes');
  }

  async goto(partidoId: number) {
    try {
      await this.page.goto(`/armarEquipos/${partidoId}`, { waitUntil: 'commit' });
    } catch (error) {
      if (error instanceof Error && error.message.includes('interrupted by another navigation')) {
        await this.page.goto(`/armarEquipos/${partidoId}`, { waitUntil: 'commit' });
      } else {
        throw error;
      }
    }
  }

  async isReady() {
    await this.countDisponibles.waitFor();
  }

  countDe(equipoId: number): Locator {
    return this.page.locator(`[data-testid="armar-equipos-count"][data-equipo-id="${equipoId}"]`);
  }

  seccionDe(equipoId: number): Locator {
    return this.page.locator(`[data-testid="armar-equipos-seccion"][data-equipo-id="${equipoId}"]`);
  }

  filaDe(nombre: string): Locator {
    return this.playerRows.filter({ hasText: nombre });
  }

  private botonAsignar(nombre: string, equipoId: number): Locator {
    return this.filaDe(nombre).locator(`[data-testid="armar-equipos-assign"][data-equipo-id="${equipoId}"]`);
  }

  async asignar(nombre: string, equipoId: number) {
    await this.botonAsignar(nombre, equipoId).click();
  }

  async equipoDe(nombre: string): Promise<number | null> {
    const botones = this.filaDe(nombre).getByTestId('armar-equipos-assign');
    const total = await botones.count();
    for (let indice = 0; indice < total; indice += 1) {
      const boton = botones.nth(indice);
      if (await boton.getAttribute('aria-pressed') === 'true') {
        return Number(await boton.getAttribute('data-equipo-id'));
      }
    }
    return null;
  }

  async moverPrimero(origenId: number, destinoId: number) {
    await this.seccionDe(origenId).locator(`[data-testid="armar-equipos-assign"][data-equipo-id="${destinoId}"]`).first().click();
  }

  async idsDe(equipoId: number): Promise<string[]> {
    const ids = await this.seccionDe(equipoId).getByTestId('armar-equipos-player-row').evaluateAll((filas) =>
      filas.map((fila) => fila.getAttribute('data-jugador-id') ?? ''),
    );
    return ids.filter((id) => id.length > 0).sort();
  }
}

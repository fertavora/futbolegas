import { expect, type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';
import { rutaGrupo } from '../helpers/grupoPrueba';

export class PlantillaPage {
  readonly page: Page;
  readonly raiz: Locator;
  readonly heading: Locator;
  readonly tabla: Locator;
  readonly filas: Locator;
  readonly busqueda: Locator;
  readonly nivel: Locator;
  readonly editar: Locator;
  readonly panel: Locator;
  readonly cuenta: Locator;
  readonly linkPlantilla: Locator;
  readonly tablaMovil: Locator;

  constructor(page: Page) {
    this.page = page;
    this.raiz = page.getByTestId('plantilla-escritorio');
    this.heading = page.getByTestId('plantilla-heading');
    this.tabla = page.getByTestId('plantilla-tabla');
    this.filas = this.tabla.getByTestId('filaPlantilla');
    this.busqueda = page.getByTestId('buscarPlantilla');
    this.nivel = this.tabla.getByTestId('plantilla-nivel');
    this.editar = this.tabla.getByTestId('editarJugadorPlantilla');
    this.panel = page.getByTestId('panelEditarJugador');
    this.cuenta = page.getByTestId('cuentaHeader');
    this.linkPlantilla = page.getByTestId('linkPlantillaMenu');
    this.tablaMovil = page.getByTestId('jugadores-table');
  }

  async goto() {
    await irA(this.page, rutaGrupo('/jugadores'));
  }

  async isReady() {
    await expect(this.heading, 'El título de la plantilla está visible').toBeVisible();
    await expect(this.tabla, 'La tabla de la plantilla está visible').toBeVisible({ timeout: 30000 });
    await expect(this.cuenta, 'La cuenta del header está hidratada').toHaveAttribute('data-hydrated', 'true', { timeout: 30000 });
  }

  ordenar(clave: 'dorsal' | 'nombre' | 'posicion' | 'nivel' | 'admin' | 'vinculada' | 'temporadas' | 'jugados') {
    return this.page.getByTestId(`ordenar-${clave}`);
  }
}

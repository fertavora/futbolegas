import { expect, type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';

export class ResumenPage {
  readonly page: Page;
  readonly raiz: Locator;
  readonly aviso: Locator;
  readonly guardarResultado: Locator;
  readonly rejilla: Locator;
  readonly columnaProximo: Locator;
  readonly columnaLateral: Locator;
  readonly clasificacion: Locator;
  readonly filasClasificacion: Locator;
  readonly verCompleta: Locator;
  readonly ultimos: Locator;
  readonly filasUltimos: Locator;
  readonly verTodos: Locator;
  readonly ficha: Locator;
  readonly vacio: Locator;
  readonly campo: Locator;
  readonly crearPartido: Locator;
  readonly editarFecha: Locator;
  readonly armarEquipos: Locator;
  readonly anadirJugador: Locator;
  readonly quitarJugador: Locator;
  readonly logo: Locator;
  readonly linkResumen: Locator;
  readonly cuenta: Locator;

  constructor(page: Page) {
    this.page = page;
    this.raiz = page.getByTestId('resumen');
    this.aviso = this.raiz.getByTestId('aviso-resultado-pendiente');
    this.guardarResultado = this.raiz.getByTestId('guardar-resultado-resumen');
    this.rejilla = this.raiz.getByTestId('rejilla-resumen');
    this.columnaProximo = this.raiz.getByTestId('columna-proximo');
    this.columnaLateral = this.raiz.getByTestId('columna-lateral');
    this.clasificacion = this.raiz.getByTestId('resumen-clasificacion');
    this.filasClasificacion = this.clasificacion.getByTestId('fila-clasificacion');
    this.verCompleta = this.raiz.getByTestId('ver-clasificacion-completa');
    this.ultimos = this.raiz.getByTestId('ultimos-partidos');
    this.filasUltimos = this.ultimos.getByTestId('fila-ultimo-partido');
    this.verTodos = this.raiz.getByTestId('ver-todos-partidos');
    this.ficha = this.raiz.getByTestId('inscripcion-partido');
    this.vacio = this.raiz.getByTestId('proximoPartidoVacio');
    this.campo = this.raiz.getByTestId('campo');
    this.crearPartido = this.raiz.getByTestId('crear-partido-resumen');
    this.editarFecha = this.raiz.getByTestId('editarPartidoFecha');
    this.armarEquipos = this.raiz.getByTestId('armarEquiposProximoPartido');
    this.anadirJugador = this.raiz.getByTestId('agregarJugadorPartido');
    this.quitarJugador = this.raiz.getByTestId('quitar-jugador-partido');
    this.logo = page.getByTestId('logoLink').filter({ visible: true });
    this.linkResumen = page.getByTestId('linkResumen');
    this.cuenta = page.getByTestId('cuentaHeader');
  }

  async goto(ruta = '/') {
    await irA(this.page, ruta);
  }

  async isReady() {
    await expect(this.raiz, 'El resumen de escritorio está visible').toBeVisible({ timeout: 30000 });
    await expect(this.ficha.or(this.vacio), 'El próximo partido del resumen terminó de cargar').toBeVisible({ timeout: 30000 });
    await expect(this.clasificacion, 'La clasificación del resumen está visible').toBeVisible({ timeout: 30000 });
    await expect(this.cuenta, 'La cuenta del header está hidratada').toHaveAttribute('data-hydrated', 'true', { timeout: 30000 });
  }
}

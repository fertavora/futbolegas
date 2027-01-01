import { type Locator, type Page } from '@playwright/test';

export class ComentariosPartidoPage {
  readonly page: Page;
  readonly seccion: Locator;
  readonly titulo: Locator;
  readonly vacio: Locator;
  readonly lista: Locator;
  readonly items: Locator;
  readonly input: Locator;
  readonly publicar: Locator;
  readonly contador: Locator;
  readonly caja: Locator;
  readonly dialogoBorrar: Locator;
  readonly confirmarBorrar: Locator;
  readonly cancelarBorrar: Locator;
  readonly lineaInicio: Locator;

  constructor(page: Page) {
    this.page = page;
    this.seccion = page.getByTestId('comentarios-partido');
    this.titulo = page.getByTestId('comentarios-titulo');
    this.vacio = page.getByTestId('comentarios-vacio');
    this.lista = page.getByTestId('comentarios-lista');
    this.items = page.getByTestId('comentario-item');
    this.input = page.getByTestId('comentario-input');
    this.publicar = page.getByTestId('comentario-publicar');
    this.contador = page.getByTestId('comentario-contador');
    this.caja = page.getByTestId('comentarios-caja');
    this.dialogoBorrar = page.getByTestId('comentario-borrar-dialogo');
    this.confirmarBorrar = page.getByTestId('comentario-borrar-confirmar');
    this.cancelarBorrar = page.getByTestId('comentario-borrar-cancelar');
    this.lineaInicio = page.getByTestId('ultimo-partido-comentarios');
  }

  reaccion(emoji: string) {
    return this.page.getByTestId(`reaccion-${emoji}`);
  }

  comentarioPorTexto(texto: string) {
    return this.items.filter({ hasText: texto });
  }
}

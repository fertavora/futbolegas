import { type Locator, type Page } from '@playwright/test';
import { irA } from '../helpers/irA';

export class JugadorDetallePage {
  readonly page: Page;
  readonly nombre: Locator;
  readonly avatar: Locator;
  readonly equipo: Locator;
  readonly ficha: Locator;
  readonly posicion: Locator;
  readonly nivel: Locator;
  readonly botonObjetar: Locator;
  readonly titulos: Locator;
  readonly estrellas: Locator;
  readonly filaEstrellas: Locator;
  readonly cuentaEstrellas: Locator;

  constructor(page: Page) {
    this.page = page;
    this.nombre = page.getByTestId('jugador-nombre');
    this.avatar = page.getByTestId('jugador-avatar');
    this.equipo = page.getByTestId('jugador-partido-equipo');
    this.ficha = page.getByTestId('jugador-ficha');
    this.posicion = page.getByTestId('jugador-posicion');
    this.nivel = page.getByTestId('jugador-nivel');
    this.botonObjetar = page.getByTestId('boton-objetar');
    this.titulos = page.getByTestId('jugador-titulo');
    this.estrellas = page.getByTestId('jugador-estrella');
    this.filaEstrellas = page.getByTestId('jugador-estrellas');
    this.cuentaEstrellas = page.getByTestId('jugador-estrellas-cuenta');
  }

  async goto(jugadorId: number | string) {
    await irA(this.page, `/jugadorDetalle/${jugadorId}`);
    await this.page.waitForURL(new RegExp(`/jugadorDetalle/${jugadorId}$`));
  }

  async isReady() {
    // El nombre y el avatar solo se pintan cuando la ficha ya tiene datos.
    // networkidle no tiene timeout (el de acción es 0): en WebKit se queda
    // esperando si analytics, una imagen o el route de QA dejan un socket
    // abierto, y el test consume los 120 s.
    await this.nombre.waitFor({ timeout: 30000 });
    await this.avatar.waitFor({ timeout: 30000 });
  }
}

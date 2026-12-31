import { expect, type Locator, type Page } from '@playwright/test';

export class EncuestaPage {
  readonly page: Page;
  readonly titulo: Locator;
  readonly empezar: Locator;
  readonly progreso: Locator;
  readonly atras: Locator;
  readonly siguiente: Locator;
  readonly saltar: Locator;
  readonly gracias: Locator;
  readonly probarDemo: Locator;
  readonly compartir: Locator;
  readonly turnstile: Locator;
  readonly error: Locator;
  readonly reintentarCaptcha: Locator;

  constructor(page: Page) {
    this.page = page;
    this.titulo = page.getByTestId('tituloEncuesta');
    this.empezar = page.getByTestId('botonEmpezarEncuesta');
    this.progreso = page.getByTestId('progresoEncuesta');
    this.atras = page.getByTestId('botonAtrasEncuesta');
    this.siguiente = page.getByTestId('botonSiguienteEncuesta');
    this.saltar = page.getByTestId('botonSaltarEncuesta');
    this.gracias = page.getByTestId('tituloGraciasEncuesta');
    this.probarDemo = page.getByTestId('botonProbarDemoEncuesta');
    this.compartir = page.getByTestId('botonCompartirEncuesta');
    this.turnstile = page.getByTestId('turnstileEncuesta');
    this.error = page.getByTestId('errorEncuesta');
    this.reintentarCaptcha = page.getByTestId('botonReintentarCaptcha');
  }

  urlBase() {
    return (process.env.WEB_BASE_URL || 'http://localhost:6301').replace(/\/$/, '');
  }

  async goto() {
    await this.page.goto(`${this.urlBase()}/encuesta`, { waitUntil: 'domcontentloaded' });
  }

  async isReady() {
    await expect(this.titulo, 'La portada de la encuesta tiene que verse').toBeVisible();
  }

  async empezarEncuesta() {
    await this.empezar.click();
    await expect(this.progreso, 'Al empezar aparece el progreso').toBeVisible();
  }

  async enviarCuandoListo() {
    await expect(this.siguiente, 'Enviar espera a que el captcha esté listo').toBeEnabled();
    await this.siguiente.click();
  }

  async saltarCuandoListo() {
    await expect(this.saltar, 'Saltar espera a que el captcha esté listo').toBeEnabled();
    await this.saltar.click();
  }
}

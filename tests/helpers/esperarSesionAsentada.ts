import { expect, type Page } from '@playwright/test';
import { HeaderPage, PerfilPage } from '../pageobjects';

// waitForURL con domcontentloaded solo ve que la URL ya cambió. El cliente
// puede seguir resolviendo la sesión y lanzar un replace que corta el
// siguiente goto. Hay que esperar al avatar y, en Mi perfil, al formulario.
export async function esperarSesionAsentada(page: Page) {
  const header = new HeaderPage(page);
  await header.waitForCuenta();
  await expect(header.botonCuenta, 'La sesión muestra el avatar').toBeVisible();
  if (new URL(page.url()).pathname === '/mi-perfil') {
    await new PerfilPage(page).isReady();
  }
  return header;
}

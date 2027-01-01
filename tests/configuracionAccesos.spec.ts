import { expect, test, type Page } from '@playwright/test';
import { cuentaJugadorPrincipal, cuentaJugadorSinAdmin } from './helpers/cuentasJugador';
import { aplicarSesion } from './helpers/sesionNavegador';
import { irA } from './helpers/irA';
import { ConfiguracionAccesosPage } from './pageobjects/ConfiguracionAccesosPage';

const MOVIL = { width: 390, height: 844 };
const ESCRITORIO = { width: 1280, height: 800 };

async function crearGrupo(page: Page, nombre: string) {
  const alta = await page.request.post('/api/grupos', {
    data: {
      nombre,
      cupo_titulares: 16,
      camisetas: [
        { nombre: 'Negro', color: '#18181B' },
        { nombre: 'Blanco', color: '#FFFFFF' },
      ],
      dia_semana: 'martes',
      hora_habitual: '21:30',
    },
  });
  expect(alta.ok(), 'Se crea el grupo de la prueba').toBeTruthy();
  const creado = await alta.json() as { slug?: string; invitacion?: string };
  expect(creado.slug, 'El grupo nuevo tiene slug').toBeTruthy();
  expect(creado.invitacion, 'El alta deja un enlace de invitación').toMatch(/\/unirme\//);
  return { slug: creado.slug!, invitacion: creado.invitacion! };
}

async function abrirSelector(accesos: ConfiguracionAccesosPage, escritorio: boolean) {
  if (escritorio) {
    await expect(accesos.selectorEscritorio, 'El selector de escritorio está visible').toBeVisible();
    return;
  }
  await expect(accesos.selectorMovil, 'El selector móvil está visible').toBeVisible();
  await accesos.selectorMovil.click();
  await expect(accesos.hojaGrupos, 'Se abre la hoja de grupos').toBeVisible();
}

test('el admin abre Administración desde el selector y el menú', { tag: '@smoke' }, async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  await aplicarSesion(page, admin.email, admin.password);
  const grupo = await crearGrupo(page, `Cfg ${Date.now().toString(36)}`);
  const accesos = new ConfiguracionAccesosPage(page);

  await test.step('en móvil el selector abre Administrar grupo', async () => {
    await page.setViewportSize(MOVIL);
    await accesos.gotoGrupo(grupo.slug);
    await accesos.isReadyGrupo();
    await abrirSelector(accesos, false);
    await expect(accesos.hojaGrupos.getByTestId('linkConfiguracionGrupo'), 'El admin ve Administrar grupo en la hoja').toBeVisible();
    await expect(accesos.hojaGrupos.getByTestId('linkConfiguracionGrupo'), 'La opción se llama Administrar grupo').toHaveText(/Administrar grupo/);
    await accesos.hojaGrupos.getByTestId('linkConfiguracionGrupo').click();
    await expect(page, 'El selector móvil lleva a Administración').toHaveURL(new RegExp(`/g/${grupo.slug}/administracion`));
    await expect(accesos.paginaAdministracion, 'Administración abre desde el selector móvil').toBeVisible({ timeout: 20000 });
  });

  await test.step('en escritorio el menú lateral solo ofrece Administración y las secciones de gestión', async () => {
    await page.setViewportSize(ESCRITORIO);
    await accesos.gotoAdministracion(grupo.slug);
    await accesos.isReadyAdministracion();
    await expect(accesos.bloqueAdministracion, 'El menú lateral muestra Administración').toBeVisible();
    expect(
      await accesos.idsEnlacesMenuLateral(),
      'El menú lateral usa Administración, Invitaciones, Objeciones, Temporadas',
    ).toEqual(['linkAdministracion', 'linkInvitaciones', 'linkObjeciones', 'linkTemporadas']);
    await expect(page.getByTestId('linkConfiguracion'), 'Ya no hay Configuración aparte').toHaveCount(0);
  });

  await test.step('en escritorio el selector abre Administrar grupo', async () => {
    await page.setViewportSize(ESCRITORIO);
    await accesos.gotoGrupo(grupo.slug);
    await accesos.isReadyGrupo();
    await expect(page.getByTestId('menuLateral'), 'El menú lateral aparece en escritorio').toBeVisible();
    await abrirSelector(accesos, true);
    const enlaceEscritorio = accesos.selectorEscritorio.getByTestId('linkConfiguracionGrupo');
    await expect(enlaceEscritorio, 'El admin ve Administrar grupo en el selector').toBeVisible();
    await enlaceEscritorio.scrollIntoViewIfNeeded();
    await enlaceEscritorio.click();
    await expect(page, 'El selector de escritorio lleva a Administración').toHaveURL(new RegExp(`/g/${grupo.slug}/administracion`), { timeout: 20000 });
    await expect(accesos.paginaAdministracion, 'Administración abre desde el selector de escritorio').toBeVisible({ timeout: 20000 });
  });
});

test('un miembro que no es admin no ve los accesos a Administración', { tag: '@smoke' }, async ({ page }) => {
  const admin = cuentaJugadorPrincipal();
  const miembro = cuentaJugadorSinAdmin();
  await aplicarSesion(page, admin.email, admin.password);
  const grupo = await crearGrupo(page, `Miembro ${Date.now().toString(36)}`);

  await aplicarSesion(page, miembro.email, miembro.password);
  const token = grupo.invitacion.split('/unirme/')[1];
  const unirse = await page.request.post(`/api/unirme/${token}`);
  expect(unirse.ok(), 'El miembro se une al grupo creado').toBeTruthy();
  await irA(page, `/g/${grupo.slug}`);
  await expect(page, 'El miembro entra al grupo creado').toHaveURL(new RegExp(`/g/${grupo.slug}`), { timeout: 20000 });

  const accesos = new ConfiguracionAccesosPage(page);

  await test.step('en móvil el selector no ofrece Administrar grupo', async () => {
    await page.setViewportSize(MOVIL);
    await accesos.gotoGrupo(grupo.slug);
    await accesos.isReadyGrupo();
    await abrirSelector(accesos, false);
    await expect(accesos.hojaGrupos.getByTestId('linkMisGrupos'), 'El miembro ve Mis grupos').toBeVisible();
    await expect(accesos.hojaGrupos.getByTestId('linkConfiguracionGrupo'), 'El miembro no ve Administrar grupo').toHaveCount(0);
  });

  await test.step('en escritorio no hay Administración en el selector ni en el menú', async () => {
    await page.setViewportSize(ESCRITORIO);
    await accesos.gotoGrupo(grupo.slug);
    await accesos.isReadyGrupo();
    await expect(accesos.selectorEscritorio, 'El selector de escritorio está visible').toBeVisible();
    await expect(accesos.selectorEscritorio.getByTestId('linkConfiguracionGrupo'), 'El miembro no ve Administrar grupo').toHaveCount(0);
    await expect(accesos.linkAdministracion, 'El miembro no ve Administración en el menú lateral').toHaveCount(0);
    await expect(accesos.bloqueAdministracion, 'El miembro no ve el bloque Administración').toHaveCount(0);
  });

  await test.step('Administración no se muestra al miembro', async () => {
    await irA(page, `/g/${grupo.slug}/administracion`);
    await expect(accesos.tituloAdministracion, 'El miembro no entra a Administración').toHaveCount(0);
    await expect(page, 'El no admin vuelve a su perfil').toHaveURL(/\/mi-perfil/);
  });
});

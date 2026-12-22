import { expect, test } from './fixtures/baseFixture';
import { AdministracionPage } from './pageobjects';

test('Administración: el dorsal 0 se guarda en el alta y al editar posición o nivel', async ({ homePage }) => {
  test.setTimeout(90000);
  const nombre = `Cero ${String(Date.now()).slice(-6)}`;
  const admin = new AdministracionPage(homePage.page);
  await homePage.gotoAdministracion();
  await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
  await homePage.page.waitForURL('**/administracion');

  await test.step('el alta acepta el dorsal 0 y lo muestra en la ficha creada', async () => {
    await admin.tabPlantilla.click();
    await admin.inputNuevoJugadorNombre.fill(nombre);
    await admin.inputNuevoJugadorDorsal.fill('0');
    await homePage.page.getByTestId('posicionPrincipalAlta-defensa').click();
    await homePage.page.getByTestId('nivelAlta-paquete').click();
    await admin.buttonGuardarNuevoJugador.click();
    await expect(homePage.page.getByTestId('errorDorsalJugador'), 'El dorsal 0 no es un error en el alta').toHaveCount(0);
    await expect(homePage.page.getByText('Jugador añadido'), 'El aviso de alta es visible').toBeVisible();

    await admin.inputBuscarJugador.fill(nombre);
    const fila = homePage.page.getByTestId('filaJugadorAdmin').filter({ hasText: nombre });
    await expect(fila.getByTestId('nombreJugadorAdmin'), 'La ficha creada por el test conserva el dorsal 0').toHaveText(`0. ${nombre}`);
  });

  await test.step('cambiar solo posición y nivel conserva el dorsal 0', async () => {
    const fila = homePage.page.getByTestId('filaJugadorAdmin').filter({ hasText: nombre });
    await fila.getByTestId('editarJugador').click();
    await expect(admin.inputDorsalEdicion, 'La edición abre con el dorsal 0').toHaveValue('0');
    await homePage.page.getByTestId('posicionPrincipalEdicion-delantero').click();
    await homePage.page.getByTestId('nivelEdicion-federado').click();
    await admin.buttonGuardarJugador.click();
    await expect(homePage.page.getByTestId('errorDorsalEdicion'), 'Guardar con dorsal 0 no muestra error de dorsal').toHaveCount(0);
    await expect(homePage.page.getByText('Jugador actualizado'), 'El aviso de edición es visible').toBeVisible();

    await admin.inputBuscarJugador.fill(nombre);
    const filaEditada = homePage.page.getByTestId('filaJugadorAdmin').filter({ hasText: nombre });
    await expect(filaEditada.getByTestId('nombreJugadorAdmin'), 'La ficha sigue mostrando el dorsal 0').toHaveText(`0. ${nombre}`);
    await expect(filaEditada, 'La ficha muestra la posición y el nivel nuevos').toContainText('Delantero · Federado');

    const publico = await homePage.page.request.get('/api/jugadores');
    const listado = await publico.json() as { data: { id: number; nombre: string; dorsal: number }[] };
    const creado = listado.data.find((jugador) => jugador.nombre === nombre);
    expect(creado, 'El jugador creado por el test está en la plantilla').toBeTruthy();
    expect(creado!.dorsal, 'La plantilla pública conserva el dorsal 0').toBe(0);

    const detalle = await homePage.page.request.get(`/api/jugadores/${creado!.id}`);
    expect(detalle.ok(), 'El detalle del jugador creado responde').toBeTruthy();
    const detalleJson = await detalle.json() as { data: { dorsal: number; posicion_principal: string; nivel?: string }[] };
    expect(detalleJson.data[0]?.dorsal, 'El detalle conserva el dorsal 0').toBe(0);
    expect(detalleJson.data[0]?.posicion_principal, 'El detalle guarda la posición editada').toBe('delantero');
  });
});

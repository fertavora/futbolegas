import { ordenarFichasPorNombre } from '@/lib/ordenarFichasPorNombre';
import { expect, test } from './fixtures/baseFixture';
import { adminRest } from './helpers/adminRest';
import { AdministracionPage } from './pageobjects';

function nombreDeFicha(texto: string) {
  const separador = texto.indexOf('. ');
  return separador === -1 ? texto : texto.slice(separador + 2);
}

/** Orden independiente del de la app: el listado visible debe coincidir con
 * localeCompare en español, sin distinguir mayúsculas ni tildes. */
function textosPorNombre(textos: string[]) {
  return [...textos].sort((a, b) =>
    nombreDeFicha(a).localeCompare(nombreDeFicha(b), 'es', { sensitivity: 'base' }),
  );
}

function textosOrdenados(textos: string[]) {
  const filas = textos.map((texto) => {
    const separador = texto.indexOf('. ');
    return {
      id: 0,
      dorsal: Number(texto.slice(0, separador)),
      nombre: texto.slice(separador + 2),
    };
  });
  return ordenarFichasPorNombre(filas).map((fila) => `${fila.dorsal}. ${fila.nombre}`);
}

test('Administración: pestañas, alta y edición de jugador', async ({ homePage, request }) => {
  test.setTimeout(90000);
  const marca = String(Date.now()).slice(-6);
  const nombreAlta = `Prueba ${marca}`;
  const admin = new AdministracionPage(homePage.page);
  await homePage.gotoAdministracion();
  await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
  await homePage.page.waitForURL('**/administracion');

  await test.step('la pestaña Partido muestra el estado vacío o el partido ya programado', async () => {
    await expect(homePage.page.getByTestId('emailAdministracion'), 'El email del admin está en una línea secundaria').toBeVisible();
    await admin.abrirPartido();
    const sinPartido = homePage.page.getByTestId('estadoSinPartido');
    await expect(homePage.page.getByTestId('titleProximoPartido'), 'La subpágina Partido termina de cargar').toBeVisible({ timeout: 30000 });
    await expect(sinPartido.or(admin.proximoPartidoFecha), 'El estado del próximo partido termina de cargar').toBeVisible({ timeout: 30000 });
    if (await sinPartido.isVisible()) {
      await expect(homePage.page.getByTestId('hintFechaPartido'), 'Hay una pista para elegir fecha').toBeVisible();
      await expect(admin.buttonAgregarPartido, 'El botón principal no aparece hasta elegir fecha').toHaveCount(0);
    } else {
      await expect(admin.proximoPartidoFecha, 'La fecha del partido programado es visible').toBeVisible();
      await expect(homePage.page.getByTestId('cambiarFechaPartido'), 'Se puede cambiar la fecha').toBeVisible();
      await expect(homePage.page.getByTestId('cancelarPartido'), 'Se puede cancelar el partido').toBeVisible();
    }
  });

  await test.step('el alta no pide teléfono y crea la ficha', async () => {
    await admin.abrirPlantilla();
    await expect(homePage.page.getByTestId('nuevoJugadorTelefono'), 'No hay campo de teléfono').toHaveCount(0);
    await admin.inputNuevoJugadorNombre.fill(nombreAlta);
    await admin.inputNuevoJugadorDorsal.fill('1');
    await homePage.page.getByTestId('posicionPrincipalAlta-defensa').click();
    await homePage.page.getByTestId('nivelAlta-paquete').click();
    await admin.buttonGuardarNuevoJugador.click();
    await expect(homePage.page.getByTestId('errorDorsalJugador'), 'Un dorsal que ya existe sigue siendo válido').toHaveCount(0);
    await expect(homePage.page.getByText('Jugador añadido'), 'El aviso de alta es visible').toBeVisible();
    await expect(admin.inputNuevoJugadorNombre, 'El nombre se vacía').toHaveValue('');
    await expect(admin.inputNuevoJugadorDorsal, 'El dorsal se vacía').toHaveValue('');
  });

  await test.step('la ficha se edita y la API pública no incluye la cuenta', async () => {
    const nombreEditado = `${nombreAlta} editado`;
    await admin.inputBuscarJugador.fill(nombreAlta);
    const fila = homePage.page.getByTestId('filaJugadorAdmin').filter({ hasText: nombreAlta });
    await fila.getByTestId('editarJugador').click();
    await expect(admin.inputNombreEdicion, 'El nombre actual viene relleno').toHaveValue(nombreAlta);
    await expect(admin.inputDorsalEdicion, 'El dorsal actual viene relleno').toHaveValue('1');
    await expect(homePage.page.getByTestId('inputTelefonoEdicion'), 'La edición no pide teléfono').toHaveCount(0);
    await admin.inputNombreEdicion.fill(nombreEditado);
    await admin.inputDorsalEdicion.fill('77');
    await homePage.page.getByTestId('posicionPrincipalEdicion-delantero').click();
    await homePage.page.getByTestId('posicionAlternativaEdicion-mediocampista').click();
    await homePage.page.getByTestId('nivelEdicion-leyenda').click();
    await admin.buttonGuardarJugador.click();
    await expect(homePage.page.getByText('Jugador actualizado'), 'El aviso de edición es visible').toBeVisible();

    await admin.inputBuscarJugador.fill(nombreEditado);
    const filaEditada = homePage.page.getByTestId('filaJugadorAdmin').filter({ hasText: nombreEditado });
    await expect(filaEditada, 'La ficha muestra el nombre y el dorsal nuevos').toContainText(`77. ${nombreEditado}`);
    await expect(filaEditada, 'La ficha muestra la posición y el nivel nuevos').toContainText('Delantero / Mediocampista · Leyenda');
    await expect(filaEditada.getByTestId('generarInvitacionJugador'), 'Un alta nueva puede recibir un enlace').toBeVisible();

    const publico = await homePage.page.request.get('/api/jugadores');
    const publicoTexto = await publico.text();
    expect(publicoTexto, 'La plantilla pública no incluye user_id').not.toContain('user_id');
    const listado = JSON.parse(publicoTexto) as { data: { id: number; nombre: string }[] };
    const creado = listado.data.find((jugador) => jugador.nombre === nombreEditado);
    expect(creado, 'El jugador editado sigue en la plantilla pública').toBeTruthy();
    const detalle = await homePage.page.request.get(`/api/jugadores/${creado!.id}`);
    const detalleTexto = await detalle.text();
    expect(detalle.ok(), 'El detalle público debe responder').toBeTruthy();
    expect(detalleTexto, 'El detalle público guarda la posición principal').toContain('delantero');
    expect(detalleTexto, 'El detalle público guarda la posición alternativa').toContain('mediocampista');
    expect(detalleTexto, 'El detalle público guarda el nivel').toContain('leyenda');
    expect(detalleTexto, 'El detalle público no incluye user_id').not.toContain('user_id');
    expect(detalleTexto, 'El detalle público no incluye created_at').not.toContain('created_at');
    expect(detalleTexto, 'El detalle público no incluye updated_at').not.toContain('updated_at');
    const anonAdmin = await request.get('/api/admin/jugadores');
    expect(anonAdmin.status(), 'Sin sesión de admin la plantilla no responde 200').not.toBe(200);
  });
});

test('Administración: la plantilla se ordena alfabéticamente por nombre', async ({ homePage }) => {
  test.setTimeout(90000);
  const marca = `Ord${String(Date.now()).slice(-7)}`;
  const dorsalBase = 10000 + (Date.now() % 40000);
  const dorsalAlvaro = dorsalBase;
  const dorsalAlvaroAcento = dorsalBase + 1;
  const dorsalAna = dorsalBase + 2;
  const dorsalNandu = dorsalBase + 3;
  const dorsalZzz = dorsalBase + 4;
  const alvaro = `alvaro ${marca}`;
  const alvaroAcento = `Álvaro ${marca}`;
  const ana = `Ana ${marca}`;
  const nandu = `Ñandú ${marca}`;
  const zzz = `Zzz ${marca}`;
  const aaron = `Aaron ${marca}`;
  const admin = new AdministracionPage(homePage.page);

  const anadir = async (nombre: string, dorsal: number) => {
    await admin.inputNuevoJugadorNombre.fill(nombre);
    await admin.inputNuevoJugadorDorsal.fill(String(dorsal));
    await homePage.page.getByTestId('posicionPrincipalAlta-defensa').click();
    await homePage.page.getByTestId('nivelAlta-paquete').click();
    await admin.buttonGuardarNuevoJugador.click();
    await expect(admin.inputNuevoJugadorNombre, 'El alta termina y vacía el nombre').toHaveValue('');
    await expect(
      admin.nombresJugador.filter({ hasText: `${dorsal}. ${nombre}` }),
      'La ficha nueva aparece en la plantilla sin recargar',
    ).toHaveCount(1);
  };

  try {
    await homePage.gotoAdministracion();
    await admin.login(process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
    await homePage.page.waitForURL('**/administracion');
    await admin.abrirPlantilla();

    await test.step('al abrir Plantilla los jugadores van de la A a la Z, no por dorsal', async () => {
      await expect(admin.nombresJugador.first(), 'La plantilla termina de cargar').toBeVisible({ timeout: 30000 });
      const textos = await admin.nombresJugador.allTextContents();
      expect(textos.length, 'La plantilla tiene al menos dos jugadores').toBeGreaterThanOrEqual(2);
      expect(
        textos,
        'El listado inicial sigue el orden alfabético español de los nombres que se muestran',
      ).toEqual(textosPorNombre(textos));
    });

    await test.step('crear fichas con tildes y mayúsculas las deja en orden alfabético', async () => {
      await anadir(zzz, dorsalZzz);
      await anadir(alvaroAcento, dorsalAlvaroAcento);
      await anadir(alvaro, dorsalAlvaro);
      await anadir(nandu, dorsalNandu);
      await anadir(ana, dorsalAna);

      const textos = await admin.nombresJugador.allTextContents();
      expect(textos, 'Tras las altas el listado completo sigue ordenado').toEqual(textosOrdenados(textos));
      expect(
        textos.filter((texto) => texto.includes(marca)),
        'Tildes y mayúsculas no cambian el orden, y el dorsal desempata nombres iguales',
      ).toEqual([
        `${dorsalAlvaro}. ${alvaro}`,
        `${dorsalAlvaroAcento}. ${alvaroAcento}`,
        `${dorsalAna}. ${ana}`,
        `${dorsalNandu}. ${nandu}`,
        `${dorsalZzz}. ${zzz}`,
      ]);
    });

    await test.step('editar un nombre reubica la ficha sin recargar', async () => {
      const fila = homePage.page.getByTestId('filaJugadorAdmin').filter({ hasText: `${dorsalZzz}. ${zzz}` });
      await fila.getByTestId('editarJugador').click();
      await expect(admin.inputNombreEdicion, 'La edición abre el nombre actual').toHaveValue(zzz);
      await admin.inputNombreEdicion.fill(aaron);
      await admin.buttonGuardarJugador.click();
      await expect(homePage.page.getByText('Jugador actualizado'), 'El aviso de edición es visible').toBeVisible();
      await expect(
        admin.nombresJugador.filter({ hasText: `${dorsalZzz}. ${aaron}` }),
        'El nombre editado aparece sin recargar',
      ).toHaveCount(1);
      await expect(admin.nombresJugador.filter({ hasText: zzz }), 'El nombre anterior ya no está').toHaveCount(0);

      const textos = await admin.nombresJugador.allTextContents();
      expect(textos, 'Tras la edición el listado completo sigue ordenado').toEqual(textosOrdenados(textos));
      expect(
        textos.filter((texto) => texto.includes(marca)),
        'El nombre editado pasa al lugar alfabético que le corresponde',
      ).toEqual([
        `${dorsalZzz}. ${aaron}`,
        `${dorsalAlvaro}. ${alvaro}`,
        `${dorsalAlvaroAcento}. ${alvaroAcento}`,
        `${dorsalAna}. ${ana}`,
        `${dorsalNandu}. ${nandu}`,
      ]);
    });
  } finally {
    await adminRest(`/rest/v1/jugadores?nombre=like.*${encodeURIComponent(marca)}*`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
  }
});

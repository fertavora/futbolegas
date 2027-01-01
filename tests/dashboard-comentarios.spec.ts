import { expect, test } from '@playwright/test';
import { aplicarSesion } from './helpers/sesionNavegador';
import { cuentaJugadorPrincipal } from './helpers/cuentasJugador';
import { fillControlado } from './helpers/fillControlado';
import { rutaGrupo } from './helpers/grupoPrueba';
import { irA } from './helpers/irA';
import { borrarFila, crearPartidoDePrueba, headersAdmin } from './helpers/partidoDePrueba';
import { ComentariosPartidoPage, PartidoDetallePage } from './pageobjects';

test('en escritorio un partido jugado deja comentar y reaccionar', { tag: '@smoke' }, async ({ page }) => {
  const cuenta = cuentaJugadorPrincipal();
  await aplicarSesion(page, cuenta.email, cuenta.password);
  const partido = await crearPartidoDePrueba(page);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const marcado = await fetch(`${url}/rest/v1/partidos?id=eq.${partido.id}`, {
    method: 'PATCH',
    headers: await headersAdmin(),
    body: JSON.stringify({ equipo1_goles: 1, equipo2_goles: 0 }),
  });
  expect(marcado.ok, 'El partido de escritorio queda jugado').toBeTruthy();

  const comentarios = new ComentariosPartidoPage(page);
  const texto = `escritorio ${Date.now().toString(36)}`;

  try {
    await test.step('la sección y la caja se ven en el detalle de escritorio', async () => {
      const detalle = new PartidoDetallePage(page);
      await irA(page, rutaGrupo(`/partidoDetalle/${partido.id}`));
      await detalle.esperarDetalle();
      await expect(comentarios.seccion, 'En escritorio aparece Comentarios').toBeVisible({ timeout: 20000 });
      await expect(comentarios.publicar, 'Publicar empieza desactivado').toBeDisabled();
      await fillControlado(comentarios.input, texto);
      await comentarios.publicar.click();
      await expect(comentarios.comentarioPorTexto(texto), 'El comentario de escritorio se publica').toBeVisible();
      await comentarios.reaccion('👏').click();
      await expect(comentarios.reaccion('👏'), 'El chip de aplauso se marca').toHaveAttribute('data-marcada', 'true');
    });
  } finally {
    await borrarFila('partidos', partido.id);
  }
});

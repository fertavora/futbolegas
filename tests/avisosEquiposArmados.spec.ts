import { expect, test, type Page } from '@playwright/test';
import { borrarFila, crearPartidoDePrueba, headersAdmin } from './helpers/partidoDePrueba';
import { AdministracionPage } from './pageobjects';

function credencialesAdmin() {
  return {
    email: process.env.TEST_USER_EMAIL || 'admin@litoralbeach.com',
    password: process.env.TEST_USER_PASSWORD || 'password123',
  };
}

async function idsJugadores(page: Page): Promise<number[]> {
  const respuesta = await page.request.get('/api/jugadores');
  expect(respuesta.ok(), 'La lista de jugadores responde').toBeTruthy();
  return ((await respuesta.json()).data as { id: number }[])
    .map((jugador) => jugador.id)
    .filter((id) => Number.isInteger(id))
    .sort((a, b) => a - b);
}

async function avisosDe(partidoId: number): Promise<{ jugador_id: number; equipo_id: number }[]> {
  const respuesta = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/avisos_equipos_armados?partido_id=eq.${partidoId}&select=jugador_id,equipo_id`,
    { headers: await headersAdmin() },
  );
  const body = await respuesta.text();
  expect(respuesta.ok, `Los avisos deben leerse (${respuesta.status} ${body.slice(0, 180)})`).toBeTruthy();
  return JSON.parse(body) as { jugador_id: number; equipo_id: number }[];
}

test('guardar equipos avisa una sola vez y solo a los titulares', async ({ page }) => {
  const partido = await crearPartidoDePrueba(page);
  const ids = await idsJugadores(page);
  expect(ids.length, 'Hacen falta tres jugadores').toBeGreaterThanOrEqual(3);
  const [rosa, amarillo, suplente] = ids;

  try {
    const alta = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/alineaciones`, {
      method: 'POST',
      headers: await headersAdmin(),
      body: JSON.stringify([
        { partido_id: partido.id, jugador_id: rosa, estado: 'titular' },
        { partido_id: partido.id, jugador_id: amarillo, estado: 'titular' },
        { partido_id: partido.id, jugador_id: suplente, estado: 'suplente' },
      ]),
    });
    expect(alta.ok, 'La convocatoria de prueba debe crearse').toBeTruthy();

    const { email, password } = credencialesAdmin();
    const pantalla = new AdministracionPage(page);
    await pantalla.goto();
    await pantalla.login(email, password);
    await page.waitForURL('**/administracion');

    const cuerpo = {
      equipo1: { id: partido.equipo1Id, jugadores: [{ id: rosa }] },
      equipo2: { id: partido.equipo2Id, jugadores: [{ id: amarillo }] },
    };

    await test.step('el primer guardado registra titular y equipo, no al suplente', async () => {
      const armado = await page.request.patch(`/api/partidos/${partido.id}/alineaciones`, { data: cuerpo });
      expect(armado.ok(), 'Guardar los equipos responde OK').toBeTruthy();
      const filas = await avisosDe(partido.id);
      const porJugador = new Map(filas.map((fila) => [fila.jugador_id, fila.equipo_id]));
      expect(porJugador.get(rosa), 'El titular de rosa queda registrado con su equipo').toBe(partido.equipo1Id);
      expect(porJugador.get(amarillo), 'El titular de amarillo queda registrado con su equipo').toBe(partido.equipo2Id);
      expect(porJugador.has(suplente), 'El suplente no recibe aviso').toBe(false);
      expect(filas.length, 'Hay un registro por titular').toBe(2);
    });

    await test.step('guardar otra vez no añade registros', async () => {
      const repetido = await page.request.patch(`/api/partidos/${partido.id}/alineaciones`, { data: cuerpo });
      expect(repetido.ok(), 'El segundo guardado responde OK').toBeTruthy();
      const filas = await avisosDe(partido.id);
      expect(filas.map((fila) => fila.jugador_id).sort((a, b) => a - b), 'Siguen solo los dos titulares').toEqual([rosa, amarillo].sort((a, b) => a - b));
    });
  } finally {
    await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/alineaciones?partido_id=eq.${partido.id}`, {
      method: 'DELETE',
      headers: await headersAdmin(),
    });
    await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL!}/rest/v1/avisos_equipos_armados?partido_id=eq.${partido.id}`, {
      method: 'DELETE',
      headers: await headersAdmin(),
    });
    await borrarFila('partidos', partido.id);
  }
});

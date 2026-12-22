import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { avisosPorEquipo, titularesParaAvisar } from '../../src/lib/avisosEquiposArmados.ts';
import { mensajeEquiposArmados, suscripcionesDestino, type SuscripcionDestino } from '../../src/lib/pushMensajes.ts';

function sub(endpoint: string, jugadorId: number | null, esAdmin = false): SuscripcionDestino {
  return { endpoint, p256dh: 'p', auth: 'a', userId: endpoint, jugadorId, esAdmin };
}

describe('avisos de equipos armados', () => {
  it('solo avisa a titulares con lado que no tengan registro', () => {
    const primera = titularesParaAvisar([
      { jugadorId: 1, equipoId: 3, estado: 'titular' },
      { jugadorId: 2, equipoId: 4, estado: null },
      { jugadorId: 3, equipoId: null, estado: 'suplente' },
      { jugadorId: 4, equipoId: 3, estado: 'baja' },
    ], []);
    assert.deepEqual(primera, [
      { jugadorId: 1, equipoId: 3 },
      { jugadorId: 2, equipoId: 4 },
    ]);
    assert.deepEqual(titularesParaAvisar([
      { jugadorId: 1, equipoId: 3, estado: 'titular' },
      { jugadorId: 2, equipoId: 4, estado: 'titular' },
    ], [1, 2]), []);
  });

  it('separa los avisos por el equipo real', () => {
    assert.deepEqual(avisosPorEquipo([
      { jugadorId: 1, equipoId: 3 },
      { jugadorId: 2, equipoId: 4 },
      { jugadorId: 9, equipoId: 8 },
    ], [
      { id: 4, nombre: 'Sur' },
      { id: 3, nombre: 'Norte' },
    ]), [
      { equipoId: 4, nombre: 'Sur', jugadores: [2] },
      { equipoId: 3, nombre: 'Norte', jugadores: [1] },
    ]);
  });

  it('el mensaje usa el nombre del equipo y abre el próximo partido', () => {
    const mensaje = mensajeEquiposArmados('Norte', '2026-12-11T21:30:00');
    assert.equal(mensaje?.title, 'Equipos armados');
    assert.equal(mensaje?.body, 'Juegas en Norte · viernes 11/12, 21:30');
    assert.equal(mensaje?.url, '/proximoPartido');
    assert.equal(mensajeEquiposArmados('  ', '2026-12-11T21:30:00'), null);
    assert.equal(mensajeEquiposArmados('Norte', 'no-es-fecha'), null);
  });

  it('el push llega solo a los titulares del lado', () => {
    const destinos = suscripcionesDestino(
      { tipo: 'equipos_armados', titulares: [2, 5] },
      [sub('rosa', 2), sub('otro', 3), sub('amarillo', 5), sub('admin', null, true), sub('suplente', 8)],
    ).map((item) => item.endpoint);
    assert.deepEqual(destinos, ['rosa', 'amarillo']);
  });
});

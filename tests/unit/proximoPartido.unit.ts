import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { elegirProximoPartido } from '../../src/lib/proximoPartido.ts';

const ahora = '2026-12-09T18:00:00';

describe('elegirProximoPartido', () => {
  it('elige el futuro más cercano y deja fuera el más lejano, el pasado y el que ya tiene resultado', () => {
    const cercano = { id: 2, fecha: '2026-12-10T19:00:00', equipo1_goles: null, equipo2_goles: null };
    const lejano = { id: 9, fecha: '2026-12-20T19:00:00', equipo1_goles: null, equipo2_goles: null };
    const pasado = { id: 1, fecha: '2026-12-01T19:00:00', equipo1_goles: null, equipo2_goles: null };
    const jugado = { id: 4, fecha: '2026-12-09T19:00:00', equipo1_goles: 3, equipo2_goles: 1 };
    const elegido = elegirProximoPartido([lejano, jugado, pasado, cercano], ahora);
    assert.equal(elegido?.id, 2);
  });

  it('un 0-0 ya es resultado y no es el próximo', () => {
    const elegido = elegirProximoPartido([
      { id: 1, fecha: '2026-12-10T19:00:00', equipo1_goles: 0, equipo2_goles: 0 },
      { id: 2, fecha: '2026-12-11T19:00:00', equipo1_goles: null, equipo2_goles: null },
    ], ahora);
    assert.equal(elegido?.id, 2);
  });

  it('sin candidatos devuelve null', () => {
    assert.equal(elegirProximoPartido([], ahora), null);
  });
});

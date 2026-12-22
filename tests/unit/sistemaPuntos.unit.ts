import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ejemploSistemaPuntos,
  parseSistemaPuntos,
  puntosDeResultado,
  sistemaPuntosCambio,
} from '../../src/lib/sistemaPuntos.ts';

describe('sistema de puntos', () => {
  it('reparte victoria, empate y derrota', () => {
    const sistema = { puntos_victoria: 5, puntos_empate: 2, puntos_derrota: 1 };
    assert.deepEqual(puntosDeResultado(3, 1, sistema), { equipo1: 5, equipo2: 1 });
    assert.deepEqual(puntosDeResultado(2, 2, sistema), { equipo1: 2, equipo2: 2 });
    assert.deepEqual(puntosDeResultado(0, 4, sistema), { equipo1: 1, equipo2: 5 });
  });

  it('valida el formulario y detecta un cambio que recalcula', () => {
    const ok = parseSistemaPuntos({ puntos_victoria: 3, puntos_empate: 1, puntos_derrota: 0 });
    assert.equal(ok.ok, true);
    assert.equal(parseSistemaPuntos({ puntos_victoria: -1, puntos_empate: 1, puntos_derrota: 0 }).ok, false);
    assert.equal(
      sistemaPuntosCambio(
        { puntos_victoria: 5, puntos_empate: 2, puntos_derrota: 1 },
        { puntos_victoria: 3, puntos_empate: 1, puntos_derrota: 0 },
      ),
      true,
    );
    const ejemplo = ejemploSistemaPuntos({ puntos_victoria: 3, puntos_empate: 1, puntos_derrota: 0 });
    assert.match(ejemplo.victoria, /suma 3/);
    assert.match(ejemplo.empate, /suma 1/);
  });
});

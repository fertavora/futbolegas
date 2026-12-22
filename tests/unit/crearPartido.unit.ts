import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mostrarCrearPartido } from '../../src/lib/crearPartido.ts';

describe('crear partido en próximo partido', () => {
  it('solo lo ofrece al admin cuando no hay partido y la sesión ya está resuelta', () => {
    assert.equal(mostrarCrearPartido({ sesionLista: true, esAdmin: true, hayPartido: false }), true);
    assert.equal(mostrarCrearPartido({ sesionLista: true, esAdmin: false, hayPartido: false }), false);
    assert.equal(mostrarCrearPartido({ sesionLista: false, esAdmin: false, hayPartido: false }), false);
    assert.equal(mostrarCrearPartido({ sesionLista: true, esAdmin: true, hayPartido: true }), false);
    assert.equal(mostrarCrearPartido({ sesionLista: false, esAdmin: true, hayPartido: false }), false);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cupoTitularesDeGrupo,
  textoCupoLleno,
  toastCupoLleno,
} from '../../src/lib/cupoTitulares.ts';
import { parseCupoTitulares } from '../../src/lib/crearGrupo.ts';

describe('cupo de titulares', () => {
  it('usa el cupo del grupo y cae al valor por defecto si no es válido', () => {
    assert.equal(cupoTitularesDeGrupo(10), 10);
    assert.equal(cupoTitularesDeGrupo('14'), 14);
    assert.equal(cupoTitularesDeGrupo(3), 16);
    assert.equal(cupoTitularesDeGrupo(null), 16);
  });

  it('acepta solo pares entre 4 y 22 al configurar el grupo', () => {
    assert.equal(parseCupoTitulares(10), 10);
    assert.equal(parseCupoTitulares(18), 18);
    assert.equal(parseCupoTitulares(15), null);
    assert.equal(parseCupoTitulares(24), null);
  });

  it('redacta el aviso con el cupo real del grupo', () => {
    assert.equal(textoCupoLleno(10), 'Las 10 plazas de titular están cubiertas');
    assert.equal(toastCupoLleno(14), 'Las 14 plazas de titular ya están cubiertas');
  });
});

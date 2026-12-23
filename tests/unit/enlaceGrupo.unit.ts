import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TEXTO_ENLACE_REVOCADO,
  rutaEnlaceGrupo,
  textoCompartirGrupo,
} from '../../src/lib/enlaceGrupo.ts';

describe('enlace del grupo', () => {
  it('arma el texto para compartir y la ruta /unirme', () => {
    assert.equal(
      textoCompartirGrupo('Grupo Norte', 'https://ejemplo.test/unirme/abc'),
      'Únete a Grupo Norte en Futbolegas: https://ejemplo.test/unirme/abc',
    );
    assert.equal(rutaEnlaceGrupo('abc'), '/unirme/abc');
    assert.match(TEXTO_ENLACE_REVOCADO, /ya no es válido/);
  });
});

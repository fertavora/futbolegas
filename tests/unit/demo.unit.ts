import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EMAIL_DEMO_POR_DEFECTO,
  esCuentaDemo,
  modoDemoActivo,
  registroCerradoEnInicio,
  slugGrupoDemo,
  urlAppReal,
} from '../../src/lib/demo.ts';

describe('cuenta demo', () => {
  it('reconoce solo el email de demostración', () => {
    assert.equal(esCuentaDemo(EMAIL_DEMO_POR_DEFECTO), true);
    assert.equal(esCuentaDemo('Demo@Futbolegas.com'), true);
    assert.equal(esCuentaDemo('jugador1@futbolegas.com'), false);
    assert.equal(esCuentaDemo(null), false);
  });

  it('usa el slug del grupo de ejemplo por defecto', () => {
    assert.equal(slugGrupoDemo(), 'ex-compis-uni');
  });

  it('deja el modo demo apagado si la variable no es true', () => {
    assert.equal(modoDemoActivo(), false);
    assert.equal(urlAppReal(), 'http://localhost:6300');
  });

  it('solo true cierra el alta de inicio en la franja de la demo', () => {
    const previo = process.env.NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO;
    try {
      delete process.env.NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO;
      assert.equal(registroCerradoEnInicio(), false);

      process.env.NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO = '';
      assert.equal(registroCerradoEnInicio(), false);

      process.env.NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO = 'false';
      assert.equal(registroCerradoEnInicio(), false);

      process.env.NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO = '1';
      assert.equal(registroCerradoEnInicio(), false);

      process.env.NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO = 'TRUE';
      assert.equal(registroCerradoEnInicio(), false);

      process.env.NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO = 'true';
      assert.equal(registroCerradoEnInicio(), true);
    } finally {
      if (previo === undefined) delete process.env.NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO;
      else process.env.NEXT_PUBLIC_REGISTRO_CERRADO_EN_INICIO = previo;
    }
  });
});

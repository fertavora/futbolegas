import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { registroCerrado } from '../../web/src/lib/registroCerrado.ts';

describe('web registroCerrado', () => {
  it('solo true cierra el registro de la web comercial', () => {
    const previo = process.env.NEXT_PUBLIC_REGISTRO_CERRADO;
    try {
      delete process.env.NEXT_PUBLIC_REGISTRO_CERRADO;
      assert.equal(registroCerrado(), false);

      process.env.NEXT_PUBLIC_REGISTRO_CERRADO = '';
      assert.equal(registroCerrado(), false);

      process.env.NEXT_PUBLIC_REGISTRO_CERRADO = 'false';
      assert.equal(registroCerrado(), false);

      process.env.NEXT_PUBLIC_REGISTRO_CERRADO = '1';
      assert.equal(registroCerrado(), false);

      process.env.NEXT_PUBLIC_REGISTRO_CERRADO = 'TRUE';
      assert.equal(registroCerrado(), false);

      process.env.NEXT_PUBLIC_REGISTRO_CERRADO = 'true';
      assert.equal(registroCerrado(), true);
    } finally {
      if (previo === undefined) delete process.env.NEXT_PUBLIC_REGISTRO_CERRADO;
      else process.env.NEXT_PUBLIC_REGISTRO_CERRADO = previo;
    }
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  QUERY_REGISTRO_CERRADO,
  destinoTrasRegistroCerrado,
  errorOauthRegistroCerrado,
  esErrorRegistroCerrado,
  registroCerrado,
  registroCerradoPedido,
  registroCerradoVisible,
  ocultarEntrarEnAccesoCerrado,
  rutaLoginConNext,
} from '../../src/lib/registroCerrado.ts';

describe('registroCerrado', () => {
  it('solo true cierra el registro', () => {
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

  it('la query cerrado=1 muestra el estado cerrado aunque el flag esté apagado', () => {
    const previo = process.env.NEXT_PUBLIC_REGISTRO_CERRADO;
    try {
      delete process.env.NEXT_PUBLIC_REGISTRO_CERRADO;
      assert.equal(registroCerradoPedido('1'), true);
      assert.equal(registroCerradoPedido('true'), true);
      assert.equal(registroCerradoPedido('0'), false);
      assert.equal(registroCerradoVisible('1'), true);
      assert.equal(registroCerradoVisible(null), false);
      assert.equal(QUERY_REGISTRO_CERRADO, 'cerrado');
    } finally {
      if (previo === undefined) delete process.env.NEXT_PUBLIC_REGISTRO_CERRADO;
      else process.env.NEXT_PUBLIC_REGISTRO_CERRADO = previo;
    }
  });

  it('oculta Entrar solo en el acceso con el alta cerrada', () => {
    const previo = process.env.NEXT_PUBLIC_REGISTRO_CERRADO;
    try {
      delete process.env.NEXT_PUBLIC_REGISTRO_CERRADO;
      assert.equal(ocultarEntrarEnAccesoCerrado('/acceso-jugadores', '1'), true);
      assert.equal(ocultarEntrarEnAccesoCerrado('/acceso-jugadores', null), false);
      assert.equal(ocultarEntrarEnAccesoCerrado('/registro', '1'), false);

      process.env.NEXT_PUBLIC_REGISTRO_CERRADO = 'true';
      assert.equal(ocultarEntrarEnAccesoCerrado('/acceso-jugadores', null), true);
      assert.equal(ocultarEntrarEnAccesoCerrado('/', null), false);
    } finally {
      if (previo === undefined) delete process.env.NEXT_PUBLIC_REGISTRO_CERRADO;
      else process.env.NEXT_PUBLIC_REGISTRO_CERRADO = previo;
    }
  });
});

describe('esErrorRegistroCerrado', () => {
  it('reconoce el código signup_disabled', () => {
    assert.equal(esErrorRegistroCerrado({ code: 'signup_disabled', message: 'nope' }), true);
    assert.equal(esErrorRegistroCerrado({ error_code: 'signup_disabled' }), true);
    assert.equal(esErrorRegistroCerrado('signup_disabled'), true);
  });

  it('reconoce el mensaje Signups not allowed', () => {
    assert.equal(esErrorRegistroCerrado('Signups not allowed for this instance'), true);
    assert.equal(
      esErrorRegistroCerrado({ message: 'Signups not allowed for this instance' }),
      true,
    );
    assert.equal(esErrorRegistroCerrado('Signup is disabled'), true);
    assert.equal(
      esErrorRegistroCerrado('Sign ups (new account creation) are disabled on the server.'),
      true,
    );
  });

  it('no confunde otros errores de alta', () => {
    assert.equal(esErrorRegistroCerrado('User already registered'), false);
    assert.equal(esErrorRegistroCerrado({ code: 'email_exists', message: 'already registered' }), false);
    assert.equal(esErrorRegistroCerrado(null), false);
    assert.equal(esErrorRegistroCerrado(''), false);
  });

  it('lee el error de OAuth en la query del callback', () => {
    assert.equal(
      errorOauthRegistroCerrado({
        error: 'access_denied',
        error_description: 'Signups not allowed for this instance',
      }),
      true,
    );
    assert.equal(
      errorOauthRegistroCerrado({ error: 'signup_disabled' }),
      true,
    );
    assert.equal(
      errorOauthRegistroCerrado({ error: 'access_denied', error_description: 'User cancelled' }),
      false,
    );
  });
});

describe('destinoTrasRegistroCerrado', () => {
  const token = 'a'.repeat(43);

  it('sin invitación manda a /registro cerrado', () => {
    assert.equal(destinoTrasRegistroCerrado({}), '/registro?cerrado=1');
  });

  it('con cookie de invitación manda a /unirme', () => {
    assert.equal(
      destinoTrasRegistroCerrado({ token }),
      `/unirme/${token}?cerrado=1`,
    );
  });

  it('con next de /unirme manda a esa invitación', () => {
    assert.equal(
      destinoTrasRegistroCerrado({ next: `/unirme/${token}` }),
      `/unirme/${token}?cerrado=1`,
    );
  });

  it('el login de la tarjeta conserva el next interno', () => {
    assert.equal(rutaLoginConNext(`/unirme/${token}`), `/acceso-jugadores?next=${encodeURIComponent(`/unirme/${token}`)}`);
    assert.equal(rutaLoginConNext(null), '/acceso-jugadores');
  });
});

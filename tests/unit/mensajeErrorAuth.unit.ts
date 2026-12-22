import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mensajeErrorAuth } from '../../src/lib/mensajeErrorAuth.ts';

describe('mensajeErrorAuth', () => {
  it('traduce credenciales inválidas', () => {
    assert.equal(mensajeErrorAuth('Invalid login credentials'), 'Correo o contraseña incorrectos.');
    assert.equal(
      mensajeErrorAuth({ message: 'Invalid login credentials' }),
      'Correo o contraseña incorrectos.',
    );
  });

  it('traduce correo sin confirmar', () => {
    assert.equal(
      mensajeErrorAuth('Email not confirmed'),
      'Debes confirmar tu correo antes de iniciar sesión.',
    );
  });

  it('traduce el límite de intentos', () => {
    assert.equal(
      mensajeErrorAuth('Request rate limit reached'),
      'Demasiados intentos. Espera un momento e inténtalo de nuevo.',
    );
    assert.equal(
      mensajeErrorAuth({ message: 'Too many requests' }),
      'Demasiados intentos. Espera un momento e inténtalo de nuevo.',
    );
  });

  it('usa un fallback genérico en español', () => {
    assert.equal(mensajeErrorAuth('Unexpected auth backend failure'), 'No se pudo iniciar sesión. Inténtalo de nuevo.');
    assert.equal(mensajeErrorAuth(null), 'No se pudo iniciar sesión. Inténtalo de nuevo.');
    assert.equal(mensajeErrorAuth(''), 'No se pudo iniciar sesión. Inténtalo de nuevo.');
  });

  it('no reescribe un mensaje que ya está en español', () => {
    assert.equal(mensajeErrorAuth('Correo o contraseña incorrectos.'), 'Correo o contraseña incorrectos.');
  });
});

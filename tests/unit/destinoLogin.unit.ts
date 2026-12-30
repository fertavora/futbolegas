import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hrefEntrar } from '../../src/lib/destinoLogin.ts';

describe('hrefEntrar', () => {
  it('manda al acceso de jugadores y nunca a /login', () => {
    assert.equal(hrefEntrar('/', ''), '/acceso-jugadores?next=%2F');
    assert.equal(
      hrefEntrar('/clasificacion', ''),
      '/acceso-jugadores?next=%2Fclasificacion',
    );
    assert.equal(hrefEntrar('/acceso-jugadores', 'cerrado=1').includes('/login'), false);
  });
});

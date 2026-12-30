import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decisionSinFicha,
  destinoTrasPrimerAlta,
  rutaCompletarPerfilAlta,
} from '../../src/lib/accesoCuenta.ts';

const TOKEN = 'a'.repeat(43);

describe('decisionSinFicha', () => {
  it('con el registro cerrado rechaza a quien no tiene ficha', () => {
    assert.equal(decisionSinFicha(true), 'rechazar');
  });

  it('con el registro abierto el primer acceso es el alta', () => {
    assert.equal(decisionSinFicha(false), 'alta');
  });
});

describe('destinoTrasPrimerAlta', () => {
  it('si viene de /unirme entra en ese grupo', () => {
    assert.equal(destinoTrasPrimerAlta({ next: `/unirme/${TOKEN}` }), `/unirme/${TOKEN}`);
    assert.equal(destinoTrasPrimerAlta({ unirme: TOKEN }), `/unirme/${TOKEN}`);
  });

  it('si no hay invitación va al asistente de crear grupo', () => {
    assert.equal(destinoTrasPrimerAlta({}), '/crear-grupo');
    assert.equal(destinoTrasPrimerAlta({ next: null }), '/crear-grupo');
  });

  it('un next interno distinto de unirme se conserva', () => {
    assert.equal(destinoTrasPrimerAlta({ next: '/clasificacion' }), '/clasificacion');
  });

  it('completar perfil lleva el destino del alta', () => {
    assert.equal(
      rutaCompletarPerfilAlta(null),
      `/completar-perfil?next=${encodeURIComponent('/crear-grupo')}`,
    );
    assert.equal(
      rutaCompletarPerfilAlta(`/unirme/${TOKEN}`),
      `/completar-perfil?next=${encodeURIComponent(`/unirme/${TOKEN}`)}`,
    );
  });
});

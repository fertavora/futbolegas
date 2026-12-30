import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  nombreTemporadaPorDefecto,
  parseNombreTemporada,
  temporadaEstaActiva,
} from '../../src/lib/temporadas.ts';

describe('temporadas', () => {
  it('nombra la temporada con el año en dos dígitos y el siguiente', () => {
    assert.equal(nombreTemporadaPorDefecto('2026-12-27'), 'Temporada 26/27');
    assert.equal(nombreTemporadaPorDefecto('2099-01-01'), 'Temporada 99/00');
  });

  it('considera activa solo la temporada sin fecha de fin', () => {
    assert.equal(temporadaEstaActiva({ fecha_fin: null }), true);
    assert.equal(temporadaEstaActiva({ fecha_fin: '2026-12-27' }), false);
  });

  it('usa el nombre por defecto si el alta llega vacía', () => {
    assert.equal(parseNombreTemporada('  Liga  ', false), 'Liga');
    assert.equal(parseNombreTemporada('', false), null);
    assert.equal(parseNombreTemporada('', true), nombreTemporadaPorDefecto());
  });
});

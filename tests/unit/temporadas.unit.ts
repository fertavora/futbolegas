import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  nombreTemporadaPorDefecto,
  parseNombreTemporada,
  rangoFechasTemporada,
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

  it('formatea el rango de fechas sin convertir zona horaria', () => {
    assert.equal(
      rangoFechasTemporada({ fecha_inicio: '2026-12-30', fecha_fin: null }),
      'Desde el 30/12/2026',
    );
    assert.equal(
      rangoFechasTemporada({ fecha_inicio: '2025-09-01', fecha_fin: '2026-06-15' }),
      '01/09/2025 – 15/06/2026',
    );
    assert.equal(
      rangoFechasTemporada({ fecha_inicio: '2026-01-05T00:00:00', fecha_fin: null }),
      'Desde el 05/01/2026',
    );
  });

  it('usa el nombre por defecto si el alta llega vacía', () => {
    assert.equal(parseNombreTemporada('  Liga  ', false), 'Liga');
    assert.equal(parseNombreTemporada('', false), null);
    assert.equal(parseNombreTemporada('', true), nombreTemporadaPorDefecto());
  });
});

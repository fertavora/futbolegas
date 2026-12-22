import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  estrellasSobreAvatar,
  ordenarTitulos,
  pillsCampeon,
  titulosDesdeFilas,
  type FilaTituloCampeon,
} from '../../src/lib/titulosCampeon.ts';

const antigua = {
  temporadaId: 1,
  nombre: 'Antigua',
  fechaInicio: '2023-09-01',
  fechaFin: '2024-06-30',
};
const media = {
  temporadaId: 2,
  nombre: 'Media',
  fechaInicio: '2024-09-01',
  fechaFin: '2025-06-30',
};
const reciente = {
  temporadaId: 3,
  nombre: 'Reciente',
  fechaInicio: '2025-09-01',
  fechaFin: '2026-06-30',
};

describe('orden de títulos', () => {
  it('pone la temporada que termina más tarde la primera', () => {
    const orden = ordenarTitulos([antigua, reciente, media]).map((titulo) => titulo.nombre);
    assert.deepEqual(orden, ['Reciente', 'Media', 'Antigua']);
  });

  it('desempata por inicio y luego por id si el fin coincide', () => {
    const mismaFin = { ...antigua, temporadaId: 9, nombre: 'Misma fin', fechaInicio: '2023-10-01' };
    const orden = ordenarTitulos([antigua, mismaFin]).map((titulo) => titulo.temporadaId);
    assert.deepEqual(orden, [9, 1]);
  });
});

describe('estrellas sobre el avatar', () => {
  it('no pinta nada sin títulos', () => {
    assert.deepEqual(estrellasSobreAvatar(0), { estrellas: 0, marca: null, etiqueta: '' });
  });

  it('deja una estrella por título hasta cinco', () => {
    assert.deepEqual(estrellasSobreAvatar(1), {
      estrellas: 1,
      marca: null,
      etiqueta: '1 título de campeón',
    });
    assert.deepEqual(estrellasSobreAvatar(5), {
      estrellas: 5,
      marca: null,
      etiqueta: '5 títulos de campeón',
    });
  });

  it('a partir de seis deja una estrella y la cuenta', () => {
    assert.deepEqual(estrellasSobreAvatar(6), {
      estrellas: 1,
      marca: '×6',
      etiqueta: '6 títulos de campeón',
    });
  });
});

describe('pills de campeón', () => {
  it('no pinta nada sin títulos', () => {
    assert.deepEqual(pillsCampeon([]), []);
  });

  it('deja una pill por temporada si hay una o dos', () => {
    assert.deepEqual(pillsCampeon([reciente, media]), [
      { texto: 'Campeón Reciente', ariaLabel: 'Campeón Reciente' },
      { texto: 'Campeón Media', ariaLabel: 'Campeón Media' },
    ]);
  });

  it('resume tres o más en una pill y lista las temporadas en el aria-label', () => {
    const [pill] = pillsCampeon([reciente, media, antigua]);
    assert.equal(pill.texto, 'Campeón ×3');
    assert.equal(pill.ariaLabel, 'Campeón Reciente, Media, Antigua');
  });
});

describe('filas de campeones_historicos', () => {
  it('acepta la temporada embebida como objeto o como array y descarta las vacías', () => {
    const filas: FilaTituloCampeon[] = [
      {
        temporada_id: antigua.temporadaId,
        temporadas: {
          nombre: antigua.nombre,
          fecha_inicio: antigua.fechaInicio,
          fecha_fin: antigua.fechaFin,
        },
      },
      {
        temporada_id: reciente.temporadaId,
        temporadas: [{
          nombre: reciente.nombre,
          fecha_inicio: reciente.fechaInicio,
          fecha_fin: reciente.fechaFin,
        }],
      },
      { temporada_id: 99, temporadas: null },
    ];
    assert.deepEqual(titulosDesdeFilas(filas), [
      { temporadaId: reciente.temporadaId, nombre: reciente.nombre },
      { temporadaId: antigua.temporadaId, nombre: antigua.nombre },
    ]);
  });
});

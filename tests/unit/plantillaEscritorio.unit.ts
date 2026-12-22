import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  filtrarPlantilla,
  normalizarFilaAdmin,
  normalizarFilaPublica,
  ordenarPlantilla,
  ordenarPlantillaPublica,
  textoPosicion,
  type FilaAdmin,
  type FilaPublica,
} from '../../src/lib/plantillaEscritorio.ts';

function fila(parcial: Partial<FilaAdmin> & Pick<FilaAdmin, 'id' | 'nombre' | 'dorsal'>): FilaAdmin {
  return {
    posicion_principal: null,
    posicion_alternativa: null,
    nivel: null,
    es_admin: false,
    vinculado: false,
    ...parcial,
  };
}

function publica(parcial: Partial<FilaPublica> & Pick<FilaPublica, 'id' | 'nombre' | 'dorsal'>): FilaPublica {
  return {
    temporadas: 0,
    total_jugados: 0,
    ...parcial,
  };
}

describe('plantilla de escritorio', () => {
  it('ordena por nombre en español y, al invertir, el desempate también cambia de sentido', () => {
    const filas = [
      fila({ id: 1, nombre: 'zeta', dorsal: 1 }),
      fila({ id: 2, nombre: 'Álvaro', dorsal: 9 }),
      fila({ id: 3, nombre: 'alvaro', dorsal: 2 }),
      fila({ id: 4, nombre: 'Ana', dorsal: 4 }),
    ];

    const asc = ordenarPlantilla(filas, 'nombre', 'asc').map((item) => item.id);
    const desc = ordenarPlantilla(filas, 'nombre', 'desc').map((item) => item.id);

    assert.deepEqual(asc, [3, 2, 4, 1]);
    assert.deepEqual(desc, [1, 4, 2, 3]);
  });

  it('ordena dorsal, posición, nivel, admin y cuenta, con los vacíos al final en ascendente', () => {
    const filas = [
      fila({ id: 1, nombre: 'a', dorsal: 10, posicion_principal: 'delantero', nivel: 'leyenda', es_admin: true, vinculado: true }),
      fila({ id: 2, nombre: 'b', dorsal: 2, posicion_principal: 'defensa', nivel: 'paquete', es_admin: false, vinculado: false }),
      fila({ id: 3, nombre: 'c', dorsal: 7, posicion_principal: null, nivel: null, es_admin: false, vinculado: true }),
    ];

    assert.deepEqual(ordenarPlantilla(filas, 'dorsal', 'asc').map((item) => item.dorsal), [2, 7, 10]);
    assert.deepEqual(ordenarPlantilla(filas, 'dorsal', 'desc').map((item) => item.dorsal), [10, 7, 2]);
    assert.deepEqual(ordenarPlantilla(filas, 'posicion', 'asc').map((item) => item.id), [2, 1, 3]);
    assert.deepEqual(ordenarPlantilla(filas, 'nivel', 'asc').map((item) => item.id), [2, 1, 3]);
    assert.deepEqual(ordenarPlantilla(filas, 'admin', 'asc').map((item) => item.es_admin), [false, false, true]);
    assert.deepEqual(ordenarPlantilla(filas, 'vinculada', 'desc').map((item) => item.vinculado), [true, true, false]);
  });

  it('la búsqueda compara nombre o dorsal y no distingue mayúsculas', () => {
    const filas = [
      fila({ id: 1, nombre: 'Nuria', dorsal: 8 }),
      fila({ id: 2, nombre: 'Óscar', dorsal: 12 }),
      fila({ id: 3, nombre: 'Ana', dorsal: 80 }),
    ];

    assert.deepEqual(filtrarPlantilla(filas, '  nur ').map((item) => item.id), [1]);
    assert.deepEqual(filtrarPlantilla(filas, '12').map((item) => item.id), [2]);
    assert.deepEqual(filtrarPlantilla(filas, '8').map((item) => item.id), [1, 3]);
    assert.equal(filtrarPlantilla(filas, '   ').length, 3);
  });

  it('ordena temporadas y jugados en la plantilla pública', () => {
    const filas = [
      publica({ id: 1, nombre: 'a', dorsal: 3, temporadas: 2, total_jugados: 1 }),
      publica({ id: 2, nombre: 'b', dorsal: 1, temporadas: 0, total_jugados: 9 }),
      publica({ id: 3, nombre: 'c', dorsal: 2, temporadas: 2, total_jugados: 4 }),
    ];

    assert.deepEqual(ordenarPlantillaPublica(filas, 'temporadas', 'asc').map((item) => item.id), [2, 1, 3]);
    assert.deepEqual(ordenarPlantillaPublica(filas, 'jugados', 'desc').map((item) => item.total_jugados), [9, 4, 1]);
    assert.deepEqual(filtrarPlantilla(filas, 'b').map((item) => item.id), [2]);
  });

  it('resume la posición y acepta la ficha de admin o la pública', () => {
    assert.equal(textoPosicion(fila({ id: 1, nombre: 'a', dorsal: 1 })), 'Sin posición');
    assert.equal(
      textoPosicion(fila({ id: 1, nombre: 'a', dorsal: 1, posicion_principal: 'defensa', posicion_alternativa: 'delantero' })),
      'Defensa / Delantero',
    );

    const admin = normalizarFilaAdmin({
      id: 4,
      nombre: 'Leo',
      dorsal: 9,
      posicion_principal: 'mediocampista',
      posicion_alternativa: null,
      nivel: 'federado',
      es_admin: false,
      vinculado: true,
    });
    assert.equal(admin?.nivel, 'federado');
    assert.equal(admin?.vinculado, true);
    assert.equal(normalizarFilaAdmin({ id: 4, nombre: 'Leo', dorsal: 9, posicion_principal: 'mediocampista', nivel: 'inventado', es_admin: false, vinculado: true }), null);

    const publicaFila = normalizarFilaPublica({
      id: 5,
      nombre: 'Ana',
      dorsal: 2,
      temporadas: 3,
      total_jugados: 8,
      avatar_image: 'logo.png',
    });
    assert.deepEqual(publicaFila, { id: 5, nombre: 'Ana', dorsal: 2, temporadas: 3, total_jugados: 8 });
    assert.equal(normalizarFilaPublica({ id: 5, nombre: 'Ana', dorsal: 2, temporadas: -1, total_jugados: 0 }), null);
  });
});

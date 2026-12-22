import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  lineasDelCampo,
  ordenarJugadoresCampo,
  repartoLineas,
} from '../../src/lib/campoPartido.ts';

type Ficha = {
  id: number;
  dorsal: number;
  posicion_principal?: string | null;
};

function ficha(id: number, dorsal: number, posicion: string | null | undefined): Ficha {
  return { id, dorsal, posicion_principal: posicion };
}

function ids(lineas: Ficha[][]): number[][] {
  return lineas.map((linea) => linea.map((jugador) => jugador.id));
}

describe('reparto de líneas', () => {
  const esperadas: Record<number, number[]> = {
    1: [1],
    2: [2],
    3: [3],
    4: [2, 2],
    5: [1, 2, 2],
    6: [1, 3, 2],
    7: [1, 3, 3],
    8: [1, 3, 2, 2],
    9: [1, 3, 3, 2],
    10: [4, 4, 2],
  };

  for (const cantidad of Object.keys(esperadas).map(Number)) {
    it(`reparte ${cantidad} ${cantidad === 1 ? 'jugador' : 'jugadores'} en ${esperadas[cantidad].join('-')}`, () => {
      const reparto = repartoLineas(cantidad);
      assert.deepEqual(reparto, esperadas[cantidad]);
      assert.equal(reparto.reduce((total, linea) => total + linea, 0), cantidad);
      assert.ok(reparto.every((linea) => linea >= 1 && linea <= (cantidad > 9 ? 4 : 3)));
    });
  }

  it('con 4 jugadores prefiere el reparto equilibrado', () => {
    assert.deepEqual(repartoLineas(4), [2, 2]);
    const desequilibrio = (linea: number[]) => Math.max(...linea) - Math.min(...linea);
    assert.ok(desequilibrio([2, 2]) < desequilibrio([1, 3]));
  });

  it('por encima de 9 no descarta a nadie y ninguna línea pasa de 4', () => {
    for (const cantidad of [10, 11, 12, 13]) {
      const reparto = repartoLineas(cantidad);
      assert.equal(reparto.reduce((total, linea) => total + linea, 0), cantidad);
      assert.ok(reparto.every((linea) => linea >= 1 && linea <= 4));
    }
    assert.deepEqual(repartoLineas(11), [4, 4, 3]);
    assert.deepEqual(repartoLineas(12), [4, 4, 4]);
    assert.deepEqual(repartoLineas(13), [4, 4, 4, 1]);
  });

  it('no arma líneas si no hay jugadores', () => {
    assert.deepEqual(repartoLineas(0), []);
    assert.deepEqual(repartoLineas(-3), []);
  });
});

describe('ordenación por posición y dorsal', () => {
  it('ordena defensa, mediocampista, delantero y deja sin posición al final', () => {
    const jugadores = [
      ficha(1, 1, 'delantero'),
      ficha(2, 2, null),
      ficha(3, 3, 'mediocampista'),
      ficha(4, 4, 'defensa'),
      ficha(5, 5, undefined),
      ficha(6, 6, 'portero'),
    ];
    assert.deepEqual(
      ordenarJugadoresCampo(jugadores).map((jugador) => jugador.id),
      [4, 3, 1, 2, 5, 6],
    );
  });

  it('desempata la misma posición por dorsal ascendente', () => {
    const jugadores = [
      ficha(1, 20, 'defensa'),
      ficha(2, 3, 'defensa'),
      ficha(3, 11, 'mediocampista'),
      ficha(4, 1, 'mediocampista'),
      ficha(5, 9, null),
      ficha(6, 2, null),
    ];
    assert.deepEqual(
      ordenarJugadoresCampo(jugadores).map((jugador) => jugador.id),
      [2, 1, 4, 3, 6, 5],
    );
  });

  it('conserva el orden de entrada si posición y dorsal coinciden', () => {
    const jugadores = [
      ficha(7, 4, 'delantero'),
      ficha(8, 4, 'delantero'),
    ];
    assert.deepEqual(ordenarJugadoresCampo(jugadores).map((jugador) => jugador.id), [7, 8]);
  });

  it('no muta la lista original', () => {
    const jugadores = [ficha(1, 9, 'delantero'), ficha(2, 1, 'defensa')];
    const copia = jugadores.map((jugador) => ({ ...jugador }));
    ordenarJugadoresCampo(jugadores);
    assert.deepEqual(jugadores, copia);
  });
});

describe('líneas del campo', () => {
  it('la primera línea es la más atrasada y nadie se pierde entre 1 y 10', () => {
    for (let cantidad = 1; cantidad <= 10; cantidad += 1) {
      const jugadores = Array.from({ length: cantidad }, (_, indice) => ficha(
        indice + 1,
        cantidad - indice,
        indice % 4 === 0 ? 'defensa' : indice % 4 === 1 ? 'mediocampista' : indice % 4 === 2 ? 'delantero' : null,
      ));
      const lineas = lineasDelCampo(jugadores);
      const planos = lineas.flat();
      assert.deepEqual(lineas.map((linea) => linea.length), repartoLineas(cantidad));
      assert.equal(planos.length, cantidad);
      assert.deepEqual(
        [...planos.map((jugador) => jugador.id)].sort((a, b) => a - b),
        jugadores.map((jugador) => jugador.id),
      );
      const ordenados = ordenarJugadoresCampo(jugadores);
      assert.equal(planos[0]?.id, ordenados[0]?.id);
    }
  });

  it('el equipo 2 invierte las líneas y mantiene el orden dentro de cada una', () => {
    const jugadores = [
      ficha(1, 10, 'defensa'),
      ficha(2, 2, 'defensa'),
      ficha(3, 7, 'mediocampista'),
      ficha(4, 1, 'delantero'),
      ficha(5, 4, null),
    ];
    const arriba = lineasDelCampo(jugadores, false);
    const abajo = lineasDelCampo(jugadores, true);
    assert.deepEqual(ids(arriba), [[2], [1, 3], [4, 5]]);
    assert.deepEqual(ids(abajo), [[4, 5], [1, 3], [2]]);
    assert.deepEqual(ids(abajo), [...ids(arriba)].reverse());
    assert.equal(abajo.at(-1)?.[0]?.id, 2);
  });
});

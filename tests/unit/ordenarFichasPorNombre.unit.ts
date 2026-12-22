import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ordenarFichasPorNombre } from '../../src/lib/ordenarFichasPorNombre.ts';

describe('ordenarFichasPorNombre', () => {
  it('ordena por nombre en español sin distinguir mayúsculas ni tildes y desempata por dorsal e id', () => {
    const fichas = [
      { id: 1, nombre: 'zeta', dorsal: 1 },
      { id: 2, nombre: 'Álvaro', dorsal: 9 },
      { id: 3, nombre: 'alvaro', dorsal: 2 },
      { id: 4, nombre: 'Ana', dorsal: 50 },
      { id: 11, nombre: 'ÁNGEL', dorsal: 1 },
      { id: 5, nombre: 'ángel', dorsal: 3 },
      { id: 12, nombre: 'angel', dorsal: 4 },
      { id: 7, nombre: 'ines', dorsal: 4 },
      { id: 6, nombre: 'Íñigo', dorsal: 8 },
      { id: 9, nombre: 'Nuria', dorsal: 2 },
      { id: 8, nombre: 'Ñoño', dorsal: 1 },
      { id: 10, nombre: 'Oscar', dorsal: 3 },
      { id: 20, nombre: 'Ana', dorsal: 1 },
      { id: 21, nombre: 'ana', dorsal: 1 },
    ];

    const ordenadas = ordenarFichasPorNombre(fichas);

    assert.deepEqual(
      ordenadas.map((ficha) => `${ficha.nombre}#${ficha.dorsal}#${ficha.id}`),
      [
        'alvaro#2#3',
        'Álvaro#9#2',
        'Ana#1#20',
        'ana#1#21',
        'Ana#50#4',
        'ÁNGEL#1#11',
        'ángel#3#5',
        'angel#4#12',
        'ines#4#7',
        'Íñigo#8#6',
        'Nuria#2#9',
        'Ñoño#1#8',
        'Oscar#3#10',
        'zeta#1#1',
      ],
    );
    assert.deepEqual(
      fichas.map((ficha) => ficha.id),
      [1, 2, 3, 4, 11, 5, 12, 7, 6, 9, 8, 10, 20, 21],
      'no muta el array original',
    );
  });
});

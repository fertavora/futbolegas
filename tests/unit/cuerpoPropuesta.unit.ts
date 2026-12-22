import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { explicarRechazoPropuesta, idsFueraDeLista, parseCuerpoPropuesta, repartirPropuesta } from '../../src/lib/cuerpoPropuesta.ts';
import { detalleFalloCliente, debeEnviarFalloAlServidor } from '../../src/lib/logErrorCliente.ts';

const respuestaPartido11 = {
  data: {
    semilla: 0,
    indice: 1,
    total: 3,
    historialDisponible: true,
    equipos: [
      { id: 3, nombre: 'Rosa', color: '#cc379b', camiseta: '/rosa.png', jugadores: [1, 2, 3, 5, 7, 8, 12, 16] },
      { id: 4, nombre: 'Amarillo', color: '#b2cf01', camiseta: '/amarillo.png', jugadores: [4, 6, 9, 10, 11, 13, 15, 19] },
    ],
    notas: ['Ana y Luis, rivales: jugaron juntos los últimos 2 partidos'],
    avisos: [],
    companeros: [{ a: 1, b: 2, juntos: 3, racha: 2 }],
  },
};

describe('respuesta de propuesta-equipos', () => {
  it('acepta el 200 del partido 11 y reparte por id de jugador', () => {
    const propuesta = parseCuerpoPropuesta(respuestaPartido11);
    assert.ok(propuesta);
    assert.equal(propuesta.semilla, 0);
    assert.equal(propuesta.indice, 1);
    assert.equal(propuesta.total, 3);
    const rosa = [1, 2, 3, 5, 7, 8, 12, 16];
    const amarillo = [4, 6, 9, 10, 11, 13, 15, 19];
    const titulares = [...rosa, ...amarillo, 14].map((id) => ({ id: id + 100, jugador: { id } }));
    const { porEquipo, sinAsignar } = repartirPropuesta(titulares, propuesta.equipos);
    assert.deepEqual(porEquipo.get(3)?.map((fila) => fila.jugador.id), rosa);
    assert.deepEqual(porEquipo.get(4)?.map((fila) => fila.jugador.id), amarillo);
    assert.deepEqual(sinAsignar.map((fila) => fila.jugador.id), [14]);
    assert.equal(explicarRechazoPropuesta(respuestaPartido11), null);
    const rosaIds = respuestaPartido11.data.equipos[0].jugadores;
    const amarilloIds = respuestaPartido11.data.equipos[1].jugadores;
    assert.deepEqual(idsFueraDeLista([...rosaIds, ...amarilloIds], [...rosaIds, ...amarilloIds]), []);
  });

  it('si los ids de la respuesta son de la fila y no del jugador, reparte igual', () => {
    const propuesta = parseCuerpoPropuesta(respuestaPartido11);
    assert.ok(propuesta);
    const titulares = propuesta.equipos.flatMap((lado) => lado.jugadores).map((idFila) => ({
      id: idFila,
      jugador: { id: idFila + 1000 },
    }));
    const { porEquipo, sinAsignar } = repartirPropuesta(titulares, propuesta.equipos);
    assert.deepEqual(porEquipo.get(3)?.map((fila) => fila.id), [1, 2, 3, 5, 7, 8, 12, 16]);
    assert.deepEqual(porEquipo.get(4)?.map((fila) => fila.id), [4, 6, 9, 10, 11, 13, 15, 19]);
    assert.deepEqual(sinAsignar, []);
    const fuera = idsFueraDeLista(
      propuesta.equipos.flatMap((lado) => lado.jugadores),
      titulares.map((fila) => fila.jugador.id),
    );
    assert.equal(fuera.length, 16);
  });

  it('el fallo que va al toast lleva mensaje, stack, url, status y cuerpo', () => {
    const error = new Error('No se pudo generar la propuesta.');
    const detalle = detalleFalloCliente({
      error,
      motivo: 'equipos[0].jugadores no es una lista de ids',
      url: '/api/partidos/11/propuesta-equipos?semilla=0',
      status: 200,
      cuerpo: respuestaPartido11,
    });
    assert.equal(detalle.mensaje, 'No se pudo generar la propuesta.');
    assert.match(detalle.stack, /Error/);
    assert.equal(detalle.url, '/api/partidos/11/propuesta-equipos?semilla=0');
    assert.equal(detalle.status, 200);
    assert.equal(detalle.motivo, 'equipos[0].jugadores no es una lista de ids');
    assert.equal(debeEnviarFalloAlServidor('production'), false);
    assert.equal(debeEnviarFalloAlServidor('development'), true);
  });

  it('sigue siendo válida si color y camiseta vienen null y el id llega como texto', () => {
    const propuesta = parseCuerpoPropuesta({
      data: {
        semilla: 0,
        indice: 1,
        total: 1,
        historialDisponible: false,
        equipos: [
          { id: '3', nombre: 'Uno', color: null, camiseta: null, jugadores: [1, 2] },
          { id: 4, nombre: 'Dos', jugadores: ['3'] },
        ],
        notas: null,
        avisos: null,
        companeros: null,
      },
    });
    assert.ok(propuesta);
    assert.equal(propuesta.equipos[0].color, '#6b7280');
    assert.equal(propuesta.equipos[0].camiseta, null);
    assert.equal(propuesta.equipos[0].id, 3);
    assert.deepEqual(propuesta.equipos[1].jugadores, [3]);
    assert.equal(propuesta.companeros, null);
  });
});

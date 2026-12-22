import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  accionesAdminProximoPartido,
  avisoDeEquipo,
  equiposEstanArmados,
  MINIMO_TITULARES_ARMAR_EQUIPOS,
  pillsInicioEquipos,
} from '../../src/lib/equiposArmados.ts';

const equipos = [
  { id: 3, nombre: 'Norte', color: '#18181b' },
  { id: 4, nombre: 'Sur', color: '#f4f4f5' },
];

describe('equipos armados', () => {
  it('no están armados si falta el lado de un titular', () => {
    assert.equal(equiposEstanArmados([
      { estado: 'titular', equipoId: 3 },
      { estado: 'titular', equipoId: null },
      { estado: 'suplente', equipoId: null },
    ]), false);
    assert.equal(equiposEstanArmados([
      { estado: 'titular', equipoId: 3 },
      { estado: null, equipoId: 4 },
    ]), true);
  });

  it('el aviso usa el nombre y el color del equipo, no un color fijo', () => {
    assert.deepEqual(avisoDeEquipo({ guardados: true, estado: 'titular', equipoId: 4, equipos }), {
      texto: 'Juegas en Sur',
      tono: 'equipo',
      color: '#f4f4f5',
    });
    assert.deepEqual(avisoDeEquipo({ guardados: true, estado: 'suplente', equipoId: null, equipos }), {
      texto: 'Estás de suplente',
      tono: 'suplente',
      color: null,
    });
    assert.equal(avisoDeEquipo({ guardados: false, estado: 'titular', equipoId: 3, equipos }), null);
  });

  it('en próximo partido el admin edita y arma solo mientras falte algún lado', () => {
    const sinLado = (cantidad: number) => Array.from({ length: cantidad }, () => ({
      estado: 'titular' as const,
      equipoId: null,
    }));
    const conLado = (cantidad: number) => Array.from({ length: cantidad }, (_, indice) => ({
      estado: 'titular' as const,
      equipoId: indice % 2 === 0 ? 3 : 4,
    }));

    assert.deepEqual(accionesAdminProximoPartido(false, sinLado(MINIMO_TITULARES_ARMAR_EQUIPOS)), {
      editarFecha: false,
      armarEquipos: false,
      anadirJugador: false,
    });
    assert.deepEqual(accionesAdminProximoPartido(true, sinLado(MINIMO_TITULARES_ARMAR_EQUIPOS - 1)), {
      editarFecha: true,
      armarEquipos: false,
      anadirJugador: true,
    });
    assert.deepEqual(accionesAdminProximoPartido(true, sinLado(MINIMO_TITULARES_ARMAR_EQUIPOS)), {
      editarFecha: true,
      armarEquipos: true,
      anadirJugador: true,
    });
    assert.deepEqual(accionesAdminProximoPartido(true, sinLado(16)), {
      editarFecha: true,
      armarEquipos: true,
      anadirJugador: true,
    });
    assert.deepEqual(accionesAdminProximoPartido(true, [
      ...conLado(MINIMO_TITULARES_ARMAR_EQUIPOS - 1),
      { estado: 'titular', equipoId: null },
      { estado: 'suplente', equipoId: null },
    ]), {
      editarFecha: true,
      armarEquipos: true,
      anadirJugador: true,
    });
    assert.deepEqual(accionesAdminProximoPartido(true, [
      ...conLado(MINIMO_TITULARES_ARMAR_EQUIPOS),
      { estado: 'suplente', equipoId: null },
    ]), {
      editarFecha: false,
      armarEquipos: false,
      anadirJugador: false,
    });
    assert.deepEqual(accionesAdminProximoPartido(true, []), {
      editarFecha: true,
      armarEquipos: false,
      anadirJugador: true,
    });
  });

  it('en inicio añade Equipos armados y el lado del titular', () => {
    assert.deepEqual(pillsInicioEquipos({ guardados: true, estado: 'titular', equipoId: 3, equipos }), [
      { texto: 'Equipos armados', tono: 'armados', color: null },
      { texto: 'Juegas en Norte', tono: 'equipo', color: '#18181b' },
    ]);
    assert.deepEqual(pillsInicioEquipos({ guardados: true, estado: 'suplente', equipoId: null, equipos }), [
      { texto: 'Equipos armados', tono: 'armados', color: null },
    ]);
  });
});

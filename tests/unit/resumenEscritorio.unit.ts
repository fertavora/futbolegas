import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  claseTonoLado,
  fechaCorta,
  golesEnNegrita,
  partidoResultadoPendiente,
  tonoLadoMarcador,
  topClasificacion,
  ultimosPartidos,
} from '../../src/lib/resumenEscritorio.ts';

const ahora = '2026-12-16T18:00:00';

function partido(id: number, fecha: string, goles1: number | null = 1, goles2: number | null = 0) {
  return { id, fecha, equipo1_goles: goles1, equipo2_goles: goles2 };
}

describe('ultimosPartidos', () => {
  it('deja fuera el futuro y se queda con los cinco pasados más recientes, en orden descendente', () => {
    const filas = [
      partido(1, '2026-12-10T19:00:00'),
      partido(2, '2026-12-16T19:00:00'),
      partido(3, '2026-12-15T19:00:00'),
      partido(4, '2026-12-14T19:00:00'),
      partido(5, '2026-12-13T19:00:00'),
      partido(6, '2026-12-12T19:00:00'),
      partido(7, '2026-12-11T19:00:00'),
    ];
    const ids = ultimosPartidos(filas, ahora).map((fila) => fila.id);
    assert.deepEqual(ids, [3, 4, 5, 6, 7]);
    assert.ok(ids.length <= 5);
  });

  it('si hay menos de cinco, devuelve los que haya', () => {
    const ids = ultimosPartidos([
      partido(1, '2026-12-01T19:00:00'),
      partido(2, '2026-12-20T19:00:00'),
    ], ahora).map((fila) => fila.id);
    assert.deepEqual(ids, [1]);
  });
});

describe('partidoResultadoPendiente', () => {
  it('elige el pasado más reciente sin los dos marcadores y no un futuro', () => {
    const elegido = partidoResultadoPendiente([
      partido(1, '2026-12-10T19:00:00', null, null),
      partido(2, '2026-12-14T19:00:00', 2, 2),
      partido(3, '2026-12-15T19:00:00', null, 1),
      partido(4, '2026-12-20T19:00:00', null, null),
    ], ahora);
    assert.equal(elegido?.id, 3);
  });

  it('un 0-0 ya es resultado', () => {
    const elegido = partidoResultadoPendiente([
      partido(1, '2026-12-15T19:00:00', 0, 0),
      partido(2, '2026-12-14T19:00:00', null, null),
    ], ahora);
    assert.equal(elegido?.id, 2);
  });

  it('sin partido jugado pendiente devuelve null', () => {
    assert.equal(partidoResultadoPendiente([
      partido(1, '2026-12-15T19:00:00', 1, 0),
      partido(2, '2026-12-20T19:00:00', null, null),
    ], ahora), null);
  });
});

describe('topClasificacion', () => {
  it('recorta a cinco sin reordenar', () => {
    const filas = [1, 2, 3, 4, 5, 6].map((id) => ({ id }));
    assert.deepEqual(topClasificacion(filas).map((fila) => fila.id), [1, 2, 3, 4, 5]);
    assert.deepEqual(topClasificacion([{ id: 9 }, { id: 8 }]).map((fila) => fila.id), [9, 8]);
  });
});

describe('golesEnNegrita', () => {
  it('marca solo al ganador', () => {
    assert.equal(golesEnNegrita(3, 1, 'equipo1'), true);
    assert.equal(golesEnNegrita(3, 1, 'equipo2'), false);
    assert.equal(golesEnNegrita(1, 1, 'equipo1'), false);
    assert.equal(golesEnNegrita(1, 1, 'equipo2'), false);
    assert.equal(golesEnNegrita(null, null, 'equipo1'), false);
    assert.equal(golesEnNegrita(0, 2, 'equipo2'), true);
  });
});

describe('tonoLadoMarcador', () => {
  it('pone al ganador en negrita y al perdedor en segundo plano', () => {
    assert.equal(tonoLadoMarcador(7, 4, 'equipo1'), 'ganador');
    assert.equal(tonoLadoMarcador(7, 4, 'equipo2'), 'perdedor');
    assert.equal(claseTonoLado('ganador').includes('font-bold'), true);
    assert.equal(claseTonoLado('perdedor').includes('text-muted-foreground'), true);
  });

  it('el empate y el pendiente no destacan un perdedor', () => {
    assert.equal(tonoLadoMarcador(4, 4, 'equipo1'), 'neutro');
    assert.equal(tonoLadoMarcador(4, 4, 'equipo2'), 'neutro');
    assert.equal(tonoLadoMarcador(null, null, 'equipo1'), 'neutro');
    assert.equal(claseTonoLado('neutro').includes('font-bold'), false);
    assert.equal(claseTonoLado('neutro').includes('text-muted-foreground'), false);
  });
});

describe('fechaCorta', () => {
  const reloj = new Date('2026-12-16T12:00:00Z');

  it('omite el año y el punto del mes cuando es el año en curso', () => {
    const texto = fechaCorta('2026-06-15T19:00:00', reloj);
    assert.equal(texto, '15 jun');
    assert.equal(texto.includes('.'), false);
  });

  it('añade el año si el partido es de otro', () => {
    assert.equal(fechaCorta('2025-06-15T19:00:00', reloj), '15 jun 2025');
  });

  it('una fecha inválida no inventa texto', () => {
    assert.equal(fechaCorta(''), '');
  });
});

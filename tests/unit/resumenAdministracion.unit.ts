import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  resumenAdministradores,
  resumenCampo,
  resumenHorario,
  resumenInvitaciones,
  resumenJugadores,
  resumenObjeciones,
  resumenPartido,
  resumenPuntos,
  resumenTemporada,
} from '../../src/lib/resumenAdministracion.ts';

describe('resúmenes de Administración', () => {
  it('arma el horario habitual como día y hora', () => {
    assert.equal(resumenHorario('jueves', '20:00:00'), 'Jueves · 20:00');
    assert.equal(resumenHorario('martes', null), 'Martes');
    assert.equal(resumenHorario(null, '21:30'), '21:30');
    assert.equal(resumenHorario(null, null), 'Sin indicar');
  });

  it('nombra el campo, los puntos y los administradores', () => {
    assert.equal(resumenCampo('Polideportivo'), 'Polideportivo');
    assert.equal(resumenCampo(''), 'Sin campo habitual');
    assert.equal(resumenPuntos(3, 2, 1), '3 · 2 · 1');
    assert.equal(resumenAdministradores(1), '1 administrador');
    assert.equal(resumenAdministradores(3), '3 administradores');
  });

  it('cuenta pendientes, jugadores y temporada activa', () => {
    assert.equal(resumenObjeciones(0), 'Ninguna pendiente');
    assert.equal(resumenObjeciones(1), '1 pendiente');
    assert.equal(resumenInvitaciones(2), '2 pendientes');
    assert.equal(resumenJugadores(1), '1 jugador');
    assert.equal(resumenTemporada('Temporada 26/27'), 'Temporada 26/27');
    assert.equal(resumenPartido(null), 'Sin partido programado');
  });
});

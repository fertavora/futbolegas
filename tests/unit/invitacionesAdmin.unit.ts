import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  NOTA_COPIAR_ENLACE,
  enlaceCopiable,
  etiquetaJugadorInvitacion,
  normalizarInvitacionPendiente,
  textoEstadoInvitacion,
} from '../../src/lib/invitacionesAdmin.ts';

describe('invitaciones de administración', () => {
  it('solo deja copiar el enlace que acaba de generarse', () => {
    assert.equal(NOTA_COPIAR_ENLACE, 'El enlace solo puede copiarse al crearla');
    assert.equal(enlaceCopiable(undefined), false);
    assert.equal(enlaceCopiable(''), false);
    assert.equal(enlaceCopiable('https://ejemplo.test/invitacion/abc'), true);
  });

  it('nombra al jugador y deja «Jugador nuevo» si la invitación no tiene ficha', () => {
    assert.equal(etiquetaJugadorInvitacion('  Ana  '), 'Ana');
    assert.equal(etiquetaJugadorInvitacion(''), 'Jugador nuevo');
    assert.equal(etiquetaJugadorInvitacion(null), 'Jugador nuevo');
  });

  it('describe la caducidad respecto al día de hoy', () => {
    const ahora = new Date('2026-06-15T18:00:00');
    assert.equal(textoEstadoInvitacion('2026-06-15T23:00:00', ahora), 'Pendiente · caduca hoy');
    assert.equal(textoEstadoInvitacion('2026-06-16T09:00:00', ahora), 'Pendiente · caduca mañana');
    const dentro = textoEstadoInvitacion('2026-06-20T09:00:00', ahora);
    assert.match(dentro, /^Pendiente · caduca el 20 /);
    assert.match(dentro, /2026$/);
  });

  it('normaliza la fila de la API y descarta las que no traen id', () => {
    assert.deepEqual(
      normalizarInvitacionPendiente({
        id: 'abc',
        expires_at: '2026-06-20T09:00:00Z',
        jugador: { id: 4, nombre: 'Ana' },
      }),
      { id: 'abc', expires_at: '2026-06-20T09:00:00Z', jugador: { id: 4, nombre: 'Ana' } },
    );
    assert.deepEqual(
      normalizarInvitacionPendiente({ id: 'abc', expires_at: '2026-06-20T09:00:00Z', jugador: null }),
      { id: 'abc', expires_at: '2026-06-20T09:00:00Z', jugador: null },
    );
    assert.equal(normalizarInvitacionPendiente({ expires_at: '2026-06-20T09:00:00Z' }), null);
    assert.equal(normalizarInvitacionPendiente({ id: 'abc', expires_at: '2026-06-20T09:00:00Z', jugador: [{ id: 'no' }] }), null);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  mostrarContadorComentario,
  resumenReacciones,
  textoComentarioValido,
  textoLineaInicio,
  tiempoRelativoComentario,
} from '../../src/lib/comentariosPartido.ts';
import {
  cantidadPendienteAviso,
  destinatarioAvisoComentarios,
  debeEnviarAvisoComentarios,
  mensajeAvisoComentarios,
  textoAvisoComentarios,
} from '../../src/lib/avisoComentarios.ts';

describe('textoComentarioValido', () => {
  it('acepta un texto recortado de hasta 500 caracteres', () => {
    assert.equal(textoComentarioValido('  hola  '), 'hola');
    assert.equal(textoComentarioValido(''), null);
    assert.equal(textoComentarioValido('x'.repeat(501)), null);
    assert.equal(textoComentarioValido('x'.repeat(500))?.length, 500);
  });
});

describe('mostrarContadorComentario', () => {
  it('aparece a partir de 400 caracteres', () => {
    assert.equal(mostrarContadorComentario(399), false);
    assert.equal(mostrarContadorComentario(400), true);
    assert.equal(mostrarContadorComentario(500), true);
  });
});

describe('tiempoRelativoComentario', () => {
  it('usa ahora, minutos y horas', () => {
    const ahora = new Date('2026-12-04T20:00:00Z');
    assert.equal(tiempoRelativoComentario('2026-12-04T19:59:30Z', ahora), 'ahora');
    assert.equal(tiempoRelativoComentario('2026-12-04T19:10:00Z', ahora), 'hace 50 min');
    assert.equal(tiempoRelativoComentario('2026-12-04T18:00:00Z', ahora), 'hace 2 h');
  });
});

describe('textoLineaInicio', () => {
  it('pinta comentarios y reacciones', () => {
    assert.equal(textoLineaInicio(3, 2), '💬 3 · 🔥 2');
  });
});

describe('resumenReacciones', () => {
  it('cuenta cada emoji y marca la propia', () => {
    const resumen = resumenReacciones(
      [
        { emoji: '⚽', user_id: 'a' },
        { emoji: '⚽', user_id: 'b' },
        { emoji: '🔥', user_id: 'a' },
      ],
      'a',
    );
    assert.deepEqual(resumen.find((fila) => fila.emoji === '⚽'), { emoji: '⚽', total: 2, mia: true });
    assert.deepEqual(resumen.find((fila) => fila.emoji === '😂'), { emoji: '😂', total: 0, mia: false });
  });
});

describe('aviso de comentarios', () => {
  it('arma el texto en singular y plural', () => {
    assert.equal(
      textoAvisoComentarios(1, '2026-12-03T19:00:00'),
      '1 comentario nuevo en el partido del jueves ⚽',
    );
    assert.equal(
      textoAvisoComentarios(3, '2026-12-03T19:00:00'),
      '3 comentarios nuevos en el partido del jueves ⚽',
    );
    assert.equal(mensajeAvisoComentarios(3, '2026-12-03T19:00:00', 12)?.url, '/partidoDetalle/12');
  });

  it('no avisa al autor, ni a quien lo desactivó, ni a quien no jugó', () => {
    assert.equal(destinatarioAvisoComentarios({
      userId: 'autor',
      autorId: 'autor',
      avisoActivo: true,
      jugoElPartido: true,
    }), false);
    assert.equal(destinatarioAvisoComentarios({
      userId: 'otro',
      autorId: 'autor',
      avisoActivo: false,
      jugoElPartido: true,
    }), false);
    assert.equal(destinatarioAvisoComentarios({
      userId: 'otro',
      autorId: 'autor',
      avisoActivo: true,
      jugoElPartido: false,
    }), false);
    assert.equal(destinatarioAvisoComentarios({
      userId: 'otro',
      autorId: 'autor',
      avisoActivo: true,
      jugoElPartido: true,
    }), true);
  });

  it('agrupa con una ventana de 30 minutos y cuenta pendientes ajenos', () => {
    const ahora = new Date('2026-12-03T20:00:00Z');
    assert.equal(debeEnviarAvisoComentarios(null, ahora), true);
    assert.equal(debeEnviarAvisoComentarios('2026-12-03T19:40:00Z', ahora), false);
    assert.equal(debeEnviarAvisoComentarios('2026-12-03T19:29:00Z', ahora), true);
    assert.equal(cantidadPendienteAviso(
      [
        { userId: 'autor', createdAt: '2026-12-03T19:50:00Z' },
        { userId: 'otro', createdAt: '2026-12-03T19:51:00Z' },
        { userId: 'dest', createdAt: '2026-12-03T19:52:00Z' },
      ],
      'dest',
      '2026-12-03T19:45:00Z',
    ), 2);
  });
});

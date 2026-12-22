import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  NOTA_CUPO_TITULARES,
  TOAST_CUPO_TITULARES,
  cuerpoRpc,
  cupoTitularesLleno,
  estadoHttpAlta,
  estadoInicialAlta,
  ordenLlegadaAlta,
  ordenLlegadaDe,
  puedeConfirmarAlta,
  resolverEstadoAlta,
  textoBotonAlta,
  textoToastAlta,
} from '../../src/lib/altaJugadorPartido.ts';

describe('alta de jugador en un partido', () => {
  it('sin body o sin estado usa titular y rechaza un estado desconocido', () => {
    assert.deepEqual(resolverEstadoAlta(null), { ok: true, estado: 'titular' });
    assert.deepEqual(resolverEstadoAlta(undefined), { ok: true, estado: 'titular' });
    assert.deepEqual(resolverEstadoAlta({}), { ok: true, estado: 'titular' });
    assert.deepEqual(resolverEstadoAlta({ estado: null }), { ok: true, estado: 'titular' });
    assert.deepEqual(resolverEstadoAlta({ estado: 'suplente' }), { ok: true, estado: 'suplente' });
    assert.deepEqual(resolverEstadoAlta({ estado: 'baja' }), { ok: true, estado: 'baja' });
    assert.deepEqual(resolverEstadoAlta({ estado: 'capitan' }), { ok: false });
    assert.deepEqual(resolverEstadoAlta({ estado: '' }), { ok: false });
    assert.deepEqual(resolverEstadoAlta([]), { ok: false });
    assert.deepEqual(resolverEstadoAlta('titular'), { ok: false });
  });

  it('con 16 titulares el alta arranca en suplente y el cupo está lleno', () => {
    assert.equal(estadoInicialAlta(0), 'titular');
    assert.equal(estadoInicialAlta(15), 'titular');
    assert.equal(estadoInicialAlta(16), 'suplente');
    assert.equal(estadoInicialAlta(17), 'suplente');
    assert.equal(cupoTitularesLleno(15), false);
    assert.equal(cupoTitularesLleno(16), true);
  });

  it('el botón, el toast y la nota dicen el estado en minúsculas', () => {
    assert.equal(textoBotonAlta('titular'), 'Añadir como titular');
    assert.equal(textoBotonAlta('suplente'), 'Añadir como suplente');
    assert.equal(textoBotonAlta('baja'), 'Añadir como baja');
    assert.equal(textoToastAlta('Nico', 'titular'), 'Nico añadido como titular');
    assert.equal(textoToastAlta('Nico', 'suplente'), 'Nico añadido como suplente');
    assert.equal(textoToastAlta('Nico', 'baja'), 'Nico añadido como baja');
    assert.equal(NOTA_CUPO_TITULARES, 'Las 16 plazas de titular están cubiertas');
    assert.equal(TOAST_CUPO_TITULARES, 'Las 16 plazas de titular ya están cubiertas');
  });

  it('no se confirma sin jugador o mientras se envía', () => {
    assert.equal(puedeConfirmarAlta(false, false), false);
    assert.equal(puedeConfirmarAlta(true, true), false);
    assert.equal(puedeConfirmarAlta(true, false), true);
  });

  it('solo el suplente conserva el orden de llegada', () => {
    assert.equal(ordenLlegadaAlta('suplente', 4), 4);
    assert.equal(ordenLlegadaAlta('titular', 4), null);
    assert.equal(ordenLlegadaAlta('baja', 4), null);
    assert.equal(ordenLlegadaAlta('suplente', null), null);
  });

  it('el cupo lleno es 409 y un estado inválido es 400', () => {
    assert.equal(estadoHttpAlta('cupo_titulares'), 409);
    assert.equal(estadoHttpAlta('estado_invalido'), 400);
    assert.equal(estadoHttpAlta('datos_invalidos'), 400);
    assert.equal(estadoHttpAlta('sin_permiso'), 403);
    assert.equal(estadoHttpAlta('partido_no_encontrado'), 404);
    assert.equal(estadoHttpAlta('jugador_no_encontrado'), 404);
    assert.equal(estadoHttpAlta('23505'), 500);
    assert.equal(estadoHttpAlta('otro'), 400);
  });

  it('lee el jsonb de la RPC y el orden de llegada', () => {
    assert.deepEqual(cuerpoRpc('{"ok":true,"code":"cupo_titulares"}'), { ok: true, code: 'cupo_titulares' });
    assert.deepEqual(cuerpoRpc({ ok: false, code: '23505' }), { ok: false, code: '23505' });
    assert.equal(cuerpoRpc('no-json'), null);
    assert.equal(cuerpoRpc(null), null);
    assert.equal(ordenLlegadaDe(8), 8);
    assert.equal(ordenLlegadaDe('12'), 12);
    assert.equal(ordenLlegadaDe(null), null);
    assert.equal(ordenLlegadaDe(''), null);
  });
});

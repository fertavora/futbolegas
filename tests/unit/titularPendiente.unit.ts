import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mensajeTitularAConfirmar, suscripcionesDestino, type SuscripcionDestino } from '../../src/lib/pushMensajes.ts';
import {
  TOAST_TITULAR_CONFIRMADO,
  esAccionPromoverTitular,
  estadoHttpPromocion,
  textoPromovido,
  textoTitularesPendientes,
} from '../../src/lib/titularPendiente.ts';

function sub(endpoint: string, jugadorId: number | null, userId = endpoint): SuscripcionDestino {
  return { endpoint, p256dh: 'p', auth: 'a', userId, jugadorId, esAdmin: false };
}

describe('titular a confirmar', () => {
  it('el aviso de armar equipos cuenta uno o varios y calla en cero', () => {
    assert.equal(textoTitularesPendientes(0), null);
    assert.equal(textoTitularesPendientes(-1), null);
    assert.equal(textoTitularesPendientes(1.5), null);
    assert.equal(textoTitularesPendientes(1), '1 titular pendiente de confirmar');
    assert.equal(textoTitularesPendientes(3), '3 titulares pendientes de confirmar');
  });

  it('el toast nombra al jugador y la confirmación es fija', () => {
    assert.equal(textoPromovido('Nico'), 'Nico pasado a titular (a confirmar)');
    assert.equal(TOAST_TITULAR_CONFIRMADO, 'Titular confirmado');
    assert.equal(esAccionPromoverTitular({ accion: 'promover_titular' }), true);
    assert.equal(esAccionPromoverTitular({}), false);
    assert.equal(esAccionPromoverTitular(null), false);
    assert.equal(esAccionPromoverTitular([]), false);
  });

  it('el cupo lleno y un jugador que no es suplente responden 409', () => {
    assert.equal(estadoHttpPromocion('cupo_titulares'), 409);
    assert.equal(estadoHttpPromocion('no_es_suplente'), 409);
    assert.equal(estadoHttpPromocion('sin_permiso'), 403);
    assert.equal(estadoHttpPromocion('partido_no_encontrado'), 404);
    assert.equal(estadoHttpPromocion('accion_invalida'), 400);
  });

  it('el push pide confirmar el día y la hora y abre el próximo partido', () => {
    const mensaje = mensajeTitularAConfirmar('2026-12-18T21:30:00');
    assert.equal(mensaje?.title, 'Has pasado a titular');
    assert.equal(mensaje?.body, 'Confirma si puedes jugar el viernes 18/12 a las 21:30.');
    assert.equal(mensaje?.url, '/proximoPartido');
    assert.equal(mensajeTitularAConfirmar('no-es-fecha'), null);
  });

  it('el push llega solo a ese jugador, no al resto ni a otro admin', () => {
    const destinos = suscripcionesDestino(
      { tipo: 'titular_a_confirmar', jugadorId: 7, userId: 'cuenta-7' },
      [
        sub('suyo', 7, 'cuenta-7'),
        sub('otro', 8, 'cuenta-8'),
        sub('admin', null, 'admin'),
        sub('misma-cuenta', null, 'cuenta-7'),
      ],
    ).map((item) => item.endpoint);
    assert.deepEqual(destinos, ['suyo', 'misma-cuenta']);
  });
});

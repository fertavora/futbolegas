import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  idsApuntados,
  mensajePartidoCancelado,
  suscripcionesDestino,
  type SuscripcionDestino,
} from '../../src/lib/pushMensajes.ts';

const FECHA = '2026-12-18T19:30:00';

function sub(
  endpoint: string,
  jugadorId: number | null,
  esAdmin = false,
): SuscripcionDestino {
  return { endpoint, p256dh: 'p', auth: 'a', userId: endpoint, jugadorId, esAdmin };
}

describe('cancelar un partido con apuntados', () => {
  it('se queda con los ids enteros leídos antes del borrado', () => {
    assert.deepEqual(idsApuntados(null), []);
    assert.deepEqual(idsApuntados(undefined), []);
    assert.deepEqual(idsApuntados([]), []);
    assert.deepEqual(idsApuntados([
      { jugador_id: 4 },
      { jugador_id: null },
      { jugador_id: '8' },
      { jugador_id: 4.5 },
      {},
      { jugador_id: 9 },
    ]), [4, 9]);
  });

  it('el aviso de cancelación solo llega a esos convocados', () => {
    const apuntados = idsApuntados([
      { jugador_id: 4 },
      { jugador_id: 9 },
      { jugador_id: null },
    ]);
    const destinos = suscripcionesDestino(
      { tipo: 'partido_cancelado', apuntados },
      [
        sub('convocado', 4),
        sub('otro-convocado', 9),
        sub('repetido', 4),
        sub('no-apuntado', 2),
        sub('admin-sin-ficha', null, true),
        sub('admin-apuntado', 9, true),
      ],
    ).map((item) => item.endpoint);

    assert.deepEqual(destinos, ['convocado', 'otro-convocado', 'repetido', 'admin-apuntado']);
    assert.equal(destinos.includes('no-apuntado'), false);
    assert.equal(destinos.includes('admin-sin-ficha'), false);
  });

  it('una lista vacía, la que quedaría tras el CASCADE, no avisa a nadie', () => {
    const destinos = suscripcionesDestino(
      { tipo: 'partido_cancelado', apuntados: idsApuntados([]) },
      [sub('convocado', 4), sub('admin', null, true)],
    );
    assert.deepEqual(destinos, []);
  });

  it('el mensaje nombra la cancelación y abre el próximo partido', () => {
    const mensaje = mensajePartidoCancelado(FECHA);
    assert.equal(mensaje?.title, 'Partido cancelado');
    assert.equal(mensaje?.url, '/proximoPartido');
    assert.match(mensaje?.body ?? '', /19:30/);
    assert.equal(mensajePartidoCancelado('no-es-fecha'), null);
  });
});

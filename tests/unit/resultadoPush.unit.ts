import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fechaDentroDePlazo } from '../../src/lib/notificaciones.ts';
import {
  debeNotificarResultado,
  mensajeResultadoPartido,
  nombreDeEquipo,
  suscripcionesDestino,
  type SuscripcionDestino,
} from '../../src/lib/pushMensajes.ts';

const VIERNES = '2026-12-04T19:00:00';
const AHORA = '2026-12-11T19:00:00';

function sub(parcial: Partial<SuscripcionDestino> & Pick<SuscripcionDestino, 'endpoint' | 'userId'>): SuscripcionDestino {
  return {
    p256dh: 'clavep256',
    auth: 'claveauth',
    jugadorId: null,
    esAdmin: false,
    ...parcial,
  };
}

describe('mensajeResultadoPartido', () => {
  it('arma título, marcador y enlace del primer resultado', () => {
    const mensaje = mensajeResultadoPartido({
      fecha: VIERNES,
      partidoId: 40,
      equipo1: 'Blanco',
      equipo2: 'Negro',
      goles1: 5,
      goles2: 3,
    });

    assert.equal(mensaje?.title, 'Resultado del partido');
    assert.equal(mensaje?.body, 'Blanco 5 - 3 Negro (viernes 04/12)');
    assert.equal(mensaje?.url, '/partidoDetalle/40');
  });

  it('usa el marcador y el día si falta el nombre de algún equipo', () => {
    const sinUno = mensajeResultadoPartido({
      fecha: VIERNES,
      partidoId: 40,
      equipo1: 'Blanco',
      equipo2: '   ',
      goles1: 2,
      goles2: 2,
    });
    const sinNinguno = mensajeResultadoPartido({
      fecha: VIERNES,
      partidoId: 7,
      equipo1: '',
      equipo2: '',
      goles1: 0,
      goles2: 1,
    });

    assert.equal(sinUno?.body, 'Partido del viernes 04/12: 2 - 2');
    assert.equal(sinUno?.title, 'Resultado del partido');
    assert.equal(sinUno?.url, '/partidoDetalle/40');
    assert.equal(sinNinguno?.body, 'Partido del viernes 04/12: 0 - 1');
    assert.equal(sinNinguno?.url, '/partidoDetalle/7');
  });

  it('no arma un mensaje si la fecha, el partido o los goles no valen', () => {
    const base = {
      fecha: VIERNES,
      partidoId: 40,
      equipo1: 'Blanco',
      equipo2: 'Negro',
      goles1: 5,
      goles2: 3,
    };
    assert.equal(mensajeResultadoPartido({ ...base, fecha: 'no-es-fecha' }), null);
    assert.equal(mensajeResultadoPartido({ ...base, partidoId: 1.5 }), null);
    assert.equal(mensajeResultadoPartido({ ...base, goles1: -1 }), null);
    assert.equal(mensajeResultadoPartido({ ...base, goles2: 1.5 }), null);
  });
});

describe('nombreDeEquipo', () => {
  it('lee el nombre embebido como objeto o como fila única', () => {
    assert.equal(nombreDeEquipo({ nombre: ' Costa ' }), 'Costa');
    assert.equal(nombreDeEquipo([{ nombre: 'Duna' }]), 'Duna');
    assert.equal(nombreDeEquipo(null), '');
    assert.equal(nombreDeEquipo({ nombre: '   ' }), '');
    assert.equal(nombreDeEquipo({}), '');
  });
});

describe('suscripcionesDestino resultado_guardado', () => {
  it('avisa a cada jugador con ficha, haya jugado o no, una vez por endpoint', () => {
    const titular = sub({ endpoint: 'https://push.example/titular', userId: 'user-titular', jugadorId: 11 });
    const noJugo = sub({ endpoint: 'https://push.example/fuera', userId: 'user-fuera', jugadorId: 13 });
    const sinFicha = sub({ endpoint: 'https://push.example/cuenta', userId: 'user-cuenta' });
    const adminSinFicha = sub({ endpoint: 'https://push.example/admin', userId: 'user-admin', esAdmin: true });
    const adminConFicha = sub({
      endpoint: 'https://push.example/admin-jugador',
      userId: 'user-admin-jugador',
      jugadorId: 20,
      esAdmin: true,
    });
    const repetida = sub({ endpoint: titular.endpoint, userId: titular.userId, jugadorId: 11 });
    const todas = [titular, noJugo, sinFicha, adminSinFicha, adminConFicha, repetida];

    const destinos = suscripcionesDestino({ tipo: 'resultado_guardado' }, todas).map((item) => item.endpoint);

    assert.deepEqual(destinos, [
      titular.endpoint,
      noJugo.endpoint,
      adminConFicha.endpoint,
    ]);
    assert.equal(destinos.filter((item) => item === titular.endpoint).length, 1);
    assert.equal(destinos.includes(sinFicha.endpoint), false);
    assert.equal(destinos.includes(adminSinFicha.endpoint), false);
  });
});

describe('debeNotificarResultado', () => {
  it('solo avisa el primer guardado de un partido de como mucho 7 días', () => {
    assert.equal(debeNotificarResultado(null, null, VIERNES, AHORA), true);
    assert.equal(
      debeNotificarResultado(null, null, '2026-12-04T19:00:00+01:00', AHORA),
      true,
      'el sufijo de zona no desplaza la hora de pared',
    );
    assert.equal(debeNotificarResultado(0, 0, VIERNES, AHORA), false);
    assert.equal(debeNotificarResultado(null, 3, VIERNES, AHORA), false);
    assert.equal(debeNotificarResultado(5, null, VIERNES, AHORA), false);
    assert.equal(debeNotificarResultado(null, null, '2026-12-04T18:59:59', AHORA), false);
    assert.equal(debeNotificarResultado(null, null, '2026-12-12T19:00:00', AHORA), true);
    assert.equal(debeNotificarResultado(null, null, null, AHORA), false);
    assert.equal(debeNotificarResultado(null, null, 'no-es-fecha', AHORA), false);
  });

  it('cuenta 7 días de reloj de la liga aunque haya cambio de hora', () => {
    const ahora = '2026-10-25T19:00:00';
    assert.equal(fechaDentroDePlazo('2026-10-18T19:00:00', ahora), true);
    assert.equal(fechaDentroDePlazo('2026-10-18T18:59:59', ahora), false);
    assert.equal(debeNotificarResultado(null, null, '2026-10-18T19:00:00', ahora), true);
    assert.equal(debeNotificarResultado(null, null, '2026-10-18T18:59:59', ahora), false);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { destinoTrasLogin } from '../../src/lib/destinoLogin.ts';
import { permisosDeCuenta } from '../../src/lib/roles.ts';
import {
  accionPermisoJugador,
  NOTA_SIN_CUENTA,
  NOTA_SOLO_PRINCIPAL,
  textoConfirmacionPermiso,
  textoToastPermiso,
} from '../../src/lib/permisosJugador.ts';
import {
  debeAvisarAdminConcedido,
  mensajeAdminConcedido,
  suscripcionesDestino,
  type SuscripcionDestino,
} from '../../src/lib/pushMensajes.ts';

const nombre = 'Ficha de prueba';

function sub(parcial: Partial<SuscripcionDestino> & Pick<SuscripcionDestino, 'endpoint' | 'userId'>): SuscripcionDestino {
  return {
    p256dh: 'p',
    auth: 'a',
    jugadorId: null,
    esAdmin: false,
    ...parcial,
  };
}

describe('permisos de la cuenta', () => {
  it('separa superadmin, jugador-admin y jugador', () => {
    assert.deepEqual(
      permisosDeCuenta({ superAdmin: true, jugadorId: null, esAdminFicha: false }),
      { isSuperAdmin: true, isAdmin: true, isPlayer: false, jugadorId: null },
    );
    assert.deepEqual(
      permisosDeCuenta({ superAdmin: false, jugadorId: 4, esAdminFicha: true }),
      { isSuperAdmin: false, isAdmin: true, isPlayer: true, jugadorId: 4 },
    );
    assert.deepEqual(
      permisosDeCuenta({ superAdmin: false, jugadorId: 4, esAdminFicha: false }),
      { isSuperAdmin: false, isAdmin: false, isPlayer: true, jugadorId: 4 },
    );
  });

  it('el jugador-admin vuelve al inicio y el superadmin sin ficha a administración', () => {
    assert.equal(
      destinoTrasLogin({ esAdmin: true, primerAcceso: false, faltaPosicion: false, sinJugador: false, next: null }),
      '/',
    );
    assert.equal(
      destinoTrasLogin({ esAdmin: true, primerAcceso: false, faltaPosicion: false, sinJugador: false, next: '/proximoPartido' }),
      '/proximoPartido',
    );
    assert.equal(
      destinoTrasLogin({ esAdmin: true, primerAcceso: false, faltaPosicion: false, next: null }),
      '/administracion',
    );
    assert.equal(
      destinoTrasLogin({ esAdmin: false, primerAcceso: false, faltaPosicion: false, sinJugador: false, next: null }),
      '/',
    );
  });
});

describe('permisos en la ficha', () => {
  it('describe cada estado de la sección Permisos', () => {
    assert.equal(accionPermisoJugador({
      vinculado: false, esAdmin: false, esPropio: false, llamanteSuperAdmin: true,
    }), 'sin-cuenta');
    assert.equal(NOTA_SIN_CUENTA, 'Necesita cuenta vinculada para ser administrador');
    assert.equal(accionPermisoJugador({
      vinculado: true, esAdmin: false, esPropio: false, llamanteSuperAdmin: false,
    }), 'conceder');
    assert.equal(
      textoConfirmacionPermiso('conceder', nombre),
      `¿Dar permisos de administrador a ${nombre}? Podrá gestionar partidos, equipos y plantilla.`,
    );
    assert.equal(textoToastPermiso('conceder', nombre), `${nombre} ahora es administrador`);
    assert.equal(accionPermisoJugador({
      vinculado: true, esAdmin: true, esPropio: false, llamanteSuperAdmin: true,
    }), 'revocar');
    assert.equal(accionPermisoJugador({
      vinculado: true, esAdmin: true, esPropio: false, llamanteSuperAdmin: false,
    }), 'solo-principal');
    assert.equal(NOTA_SOLO_PRINCIPAL, 'Solo el administrador principal puede quitar este permiso');
    assert.equal(accionPermisoJugador({
      vinculado: true, esAdmin: true, esPropio: true, llamanteSuperAdmin: false,
    }), 'revocar-propio');
    assert.equal(
      textoConfirmacionPermiso('revocar-propio', nombre),
      '¿Dejar de ser administrador? Perderás el acceso a Administración al instante.',
    );
    assert.equal(textoToastPermiso('revocar-propio', nombre), 'Ya no eres administrador');
    assert.equal(accionPermisoJugador({
      vinculado: true, esAdmin: true, esPropio: true, llamanteSuperAdmin: true,
    }), 'sin-accion');
  });
});

describe('aviso al conceder admin', () => {
  it('prepara el push solo en el paso de false a true y solo para ese jugador', () => {
    const aviso = mensajeAdminConcedido();
    assert.equal(aviso.title, 'Permisos de administrador');
    assert.equal(aviso.body, 'Ahora tienes acceso a Administración en Futbolegas.');
    assert.equal(aviso.url, '/administracion');
    assert.equal(debeAvisarAdminConcedido(false, true), true);
    assert.equal(debeAvisarAdminConcedido(true, true), false);
    assert.equal(debeAvisarAdminConcedido(true, false), false);
    assert.equal(debeAvisarAdminConcedido(false, false), false);

    const propio = sub({ endpoint: 'https://push.example/propio', userId: 'user-propio', jugadorId: 8 });
    const otro = sub({ endpoint: 'https://push.example/otro', userId: 'user-otro', jugadorId: 9 });
    const principal = sub({ endpoint: 'https://push.example/principal', userId: 'user-principal', esAdmin: true });
    const repetido = sub({ endpoint: 'https://push.example/propio', userId: 'user-propio', jugadorId: 8 });
    const elegidas = suscripcionesDestino(
      { tipo: 'admin_concedido', jugadorId: 8, userId: 'user-propio' },
      [propio, otro, principal, repetido],
    );
    assert.deepEqual(elegidas.map((fila) => fila.endpoint), ['https://push.example/propio']);
  });
});

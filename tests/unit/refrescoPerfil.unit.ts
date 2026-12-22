import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { permisosDeCuenta } from '../../src/lib/roles.ts';
import {
  accionRefrescoPerfil,
  clasificarLecturaPerfil,
  ESPERA_REFRESCO_PERFIL_MS,
  MENSAJE_REFRESCO_PERFIL,
  perfilTrasLectura,
} from '../../src/lib/refrescoPerfil.ts';
import type { JugadorPerfil } from '../../src/types/Jugador.ts';

function ficha(esAdmin: boolean): JugadorPerfil {
  return {
    id: 4,
    dorsal: 7,
    nombre: 'Ficha de prueba',
    avatar_image: '4.png',
    es_admin: esAdmin,
  };
}

function veAdministracion(perfil: JugadorPerfil | null): boolean {
  return permisosDeCuenta({
    superAdmin: false,
    jugadorId: perfil?.id ?? null,
    esAdminFicha: perfil?.es_admin === true,
  }).isAdmin;
}

describe('refresco del perfil en primer plano', () => {
  it('muestra o esconde Administración según es_admin, sin borrar la ficha si la red falla', () => {
    let perfil: JugadorPerfil | null = ficha(false);
    assert.equal(veAdministracion(perfil), false);

    perfil = perfilTrasLectura(perfil, clasificarLecturaPerfil({
      ok: false,
      status: 503,
      data: null,
    }));
    assert.equal(veAdministracion(perfil), false, 'un 503 deja el rol como estaba');

    perfil = perfilTrasLectura(perfil, clasificarLecturaPerfil({
      ok: true,
      status: 200,
      data: ficha(true),
    }));
    assert.equal(veAdministracion(perfil), true, 'al volver, el menú gana Administración');

    perfil = perfilTrasLectura(perfil, { estado: 'transitorio' });
    assert.equal(veAdministracion(perfil), true, 'un corte de red no quita el rol recién visto');

    perfil = perfilTrasLectura(perfil, clasificarLecturaPerfil({
      ok: true,
      status: 200,
      data: ficha(false),
    }));
    assert.equal(veAdministracion(perfil), false, 'quitar el rol esconde Administración');

    assert.equal(perfilTrasLectura(perfil, clasificarLecturaPerfil({
      ok: false,
      status: 404,
      data: null,
    })), null);
    assert.equal(perfilTrasLectura(ficha(true), clasificarLecturaPerfil({
      ok: false,
      status: 401,
      data: null,
    })), null);
    assert.equal(
      clasificarLecturaPerfil({ ok: true, status: 200, data: { nombre: 'sin id' } }).estado,
      'transitorio',
    );
  });

  it('agrupa focus y visibility, y al abrir el menú no espera', () => {
    const espera = ESPERA_REFRESCO_PERFIL_MS;
    assert.equal(accionRefrescoPerfil({
      haySesion: false,
      forzar: true,
      enCurso: false,
      ahora: 10_000,
      ultimoInicio: 0,
    }), 'sin-sesion');
    assert.equal(accionRefrescoPerfil({
      haySesion: true,
      forzar: false,
      enCurso: true,
      ahora: 10_000,
      ultimoInicio: 9_000,
    }), 'en-curso');
    assert.equal(accionRefrescoPerfil({
      haySesion: true,
      forzar: false,
      enCurso: false,
      ahora: 10_000,
      ultimoInicio: 10_000 - espera + 1,
    }), 'espera');
    assert.equal(accionRefrescoPerfil({
      haySesion: true,
      forzar: false,
      enCurso: false,
      ahora: 10_000,
      ultimoInicio: 10_000 - espera,
    }), 'pedir');
    assert.equal(accionRefrescoPerfil({
      haySesion: true,
      forzar: true,
      enCurso: false,
      ahora: 10_000,
      ultimoInicio: 9_900,
    }), 'pedir');
  });

  it('el service worker pide el refresco al pulsar la notificación', () => {
    const worker = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
    assert.match(worker, new RegExp(`postMessage\\(\\{ type: '${MENSAJE_REFRESCO_PERFIL}' \\}\\)`));
  });
});

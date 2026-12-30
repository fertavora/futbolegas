import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { destinoTrasLogin } from '../../src/lib/destinoLogin.ts';
import {
  destinoTrasFicha,
  extraerTokenInvitacion,
  horarioGrupoTexto,
  nombrePerfilValido,
  rutaUnirme,
  slugCandidatoDesdeNombre,
} from '../../src/lib/onboarding.ts';

const TOKEN = 'a'.repeat(43);

describe('onboarding', () => {
  it('saca el token de un enlace /unirme, /invitacion o del código', () => {
    assert.equal(extraerTokenInvitacion(TOKEN), TOKEN);
    assert.equal(extraerTokenInvitacion(`/unirme/${TOKEN}`), TOKEN);
    assert.equal(extraerTokenInvitacion(`https://futbolegas.example/unirme/${TOKEN}`), TOKEN);
    assert.equal(extraerTokenInvitacion(`/invitacion/${TOKEN}`), TOKEN);
    assert.equal(extraerTokenInvitacion('corto'), null);
    assert.equal(rutaUnirme(TOKEN), `/unirme/${TOKEN}`);
  });

  it('valida el nombre del perfil y arma el horario visible', () => {
    assert.equal(nombrePerfilValido('Ana'), true);
    assert.equal(nombrePerfilValido('A'), false);
    assert.equal(horarioGrupoTexto('martes', '20:00:00'), 'Martes · 20:00');
    assert.equal(horarioGrupoTexto(null, null), null);
  });

  it('genera un slug kebab a partir del nombre', () => {
    assert.equal(slugCandidatoDesdeNombre('Peña Los Amigos'), 'pena-los-amigos');
    assert.equal(destinoTrasFicha({ unirme: TOKEN }), `/unirme/${TOKEN}`);
    assert.equal(destinoTrasFicha({}), '/crear-grupo');
  });

  it('tras el login vuelve a /unirme aunque sea el primer acceso', () => {
    assert.equal(
      destinoTrasLogin({
        esAdmin: false,
        primerAcceso: true,
        faltaPosicion: true,
        sinJugador: false,
        next: `/unirme/${TOKEN}`,
      }),
      `/unirme/${TOKEN}`,
    );
  });
});

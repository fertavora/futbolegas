import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseJugadorAdmin, parsePerfilUpdate } from '../../src/lib/playerOptions.ts';

const alta = {
  nombre: 'Jugador de prueba',
  dorsal: 0,
  posicion_principal: 'defensa',
  posicion_alternativa: null,
  nivel: 'paquete',
};

describe('alta de jugador con dorsal 0', () => {
  it('acepta el dorsal 0 y lo conserva como número', () => {
    const resultado = parseJugadorAdmin(alta);
    assert.equal(resultado.ok, true);
    if (!resultado.ok) return;
    assert.equal(resultado.value.dorsal, 0);
    assert.equal(resultado.value.posicion_principal, 'defensa');
    assert.equal(resultado.value.nivel, 'paquete');
  });

  it('acepta el dorsal 0 enviado como texto', () => {
    const resultado = parseJugadorAdmin({ ...alta, dorsal: '0' });
    assert.equal(resultado.ok, true);
    if (!resultado.ok) return;
    assert.equal(resultado.value.dorsal, 0);
  });

  it('sigue rechazando vacío, null, negativos y decimales', () => {
    for (const dorsal of ['', '   ', null, undefined, -1, 1.5, false]) {
      const resultado = parseJugadorAdmin({ ...alta, dorsal });
      assert.equal(resultado.ok, false, `dorsal ${String(dorsal)} debe ser inválido`);
      if (!resultado.ok) assert.equal(resultado.field, 'dorsal');
    }
  });
});

describe('edición de jugador con dorsal 0', () => {
  it('guarda un cambio de posición y nivel sin convertir el dorsal 0 en null', () => {
    const resultado = parseJugadorAdmin({
      ...alta,
      dorsal: 0,
      posicion_principal: 'delantero',
      posicion_alternativa: 'mediocampista',
      nivel: 'federado',
    });
    assert.equal(resultado.ok, true);
    if (!resultado.ok) return;
    assert.equal(resultado.value.dorsal, 0);
    assert.equal(resultado.value.posicion_principal, 'delantero');
    assert.equal(resultado.value.posicion_alternativa, 'mediocampista');
    assert.equal(resultado.value.nivel, 'federado');
  });

  it('rechaza un dorsal negativo aunque el resto de la ficha sea válido', () => {
    const resultado = parseJugadorAdmin({ ...alta, dorsal: -1, posicion_principal: 'delantero' });
    assert.equal(resultado.ok, false);
    if (!resultado.ok) {
      assert.equal(resultado.field, 'dorsal');
      assert.equal(resultado.error, 'El dorsal no es válido');
    }
  });
});

describe('edición del propio perfil', () => {
  it('no reescribe el dorsal: un 0 en el cuerpo se rechaza y un cambio de posición no lo incluye', () => {
    const conCero = parsePerfilUpdate({
      nombre: 'Jugador de prueba',
      dorsal: 0,
      posicion_principal: 'delantero',
      posicion_alternativa: null,
      nivel: 'federado',
    });
    assert.equal(conCero.ok, false);

    const sinDorsal = parsePerfilUpdate({
      nombre: 'Jugador de prueba',
      posicion_principal: 'delantero',
      posicion_alternativa: null,
      nivel: 'federado',
    });
    assert.equal(sinDorsal.ok, true);
    if (!sinDorsal.ok) return;
    assert.equal('dorsal' in sinDorsal.value, false);
    assert.equal(sinDorsal.value.posicion_principal, 'delantero');
    assert.equal(sinDorsal.value.nivel, 'federado');
  });
});

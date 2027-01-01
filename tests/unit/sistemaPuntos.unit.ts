import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CRITERIOS_DESEMPATE_CLASIFICACION,
  PUNTOS_CALCULO_ACTUAL,
  PUNTOS_CLASICO,
  PUNTOS_POR_DEFECTO,
  PRESETS_SISTEMA_PUNTOS,
  claveAvisoSistemaPuntos,
  ejemploSistemaPuntos,
  parseSistemaPuntos,
  presetDeSistema,
  puntosDeResultado,
  sistemaPuntosCambio,
  textoAvisoSistemaPuntos,
  textoPuntosGanados,
  textoSistemaPuntos,
} from '../../src/lib/sistemaPuntos.ts';

describe('sistema de puntos', () => {
  it('usa 3, 2 y 1 por defecto y deja 5, 2 y 1 para el cálculo anterior', () => {
    assert.deepEqual(PUNTOS_POR_DEFECTO, { puntos_victoria: 3, puntos_empate: 2, puntos_derrota: 1 });
    assert.deepEqual(PUNTOS_CLASICO, { puntos_victoria: 3, puntos_empate: 1, puntos_derrota: 0 });
    assert.deepEqual(PUNTOS_CALCULO_ACTUAL, { puntos_victoria: 5, puntos_empate: 2, puntos_derrota: 1 });
    assert.equal(PRESETS_SISTEMA_PUNTOS.length, 2);
    assert.equal(PRESETS_SISTEMA_PUNTOS[0].id, 'futbolegas');
    assert.equal(PRESETS_SISTEMA_PUNTOS[1].id, 'clasico');
  });

  it('marca 5/2/1 como personalizado y reconoce los presets', () => {
    assert.equal(presetDeSistema(PUNTOS_POR_DEFECTO), 'futbolegas');
    assert.equal(presetDeSistema(PUNTOS_CLASICO), 'clasico');
    assert.equal(presetDeSistema(PUNTOS_CALCULO_ACTUAL), 'personalizado');
    assert.equal(textoSistemaPuntos(PUNTOS_POR_DEFECTO), 'Victoria 3 · Empate 2 · Derrota 1');
    assert.equal(textoPuntosGanados(3), '+3');
  });

  it('reparte victoria, empate y derrota', () => {
    const sistema = { puntos_victoria: 5, puntos_empate: 2, puntos_derrota: 1 };
    assert.deepEqual(puntosDeResultado(3, 1, sistema), { equipo1: 5, equipo2: 1 });
    assert.deepEqual(puntosDeResultado(2, 2, sistema), { equipo1: 2, equipo2: 2 });
    assert.deepEqual(puntosDeResultado(0, 4, sistema), { equipo1: 1, equipo2: 5 });
    assert.deepEqual(puntosDeResultado(2, 0, PUNTOS_POR_DEFECTO), { equipo1: 3, equipo2: 1 });
  });

  it('valida el formulario y detecta un cambio que recalcula', () => {
    const ok = parseSistemaPuntos({ puntos_victoria: 3, puntos_empate: 2, puntos_derrota: 1 });
    assert.equal(ok.ok, true);
    assert.equal(parseSistemaPuntos({ puntos_victoria: -1, puntos_empate: 1, puntos_derrota: 0 }).ok, false);
    assert.equal(
      sistemaPuntosCambio(
        { puntos_victoria: 5, puntos_empate: 2, puntos_derrota: 1 },
        { puntos_victoria: 3, puntos_empate: 1, puntos_derrota: 0 },
      ),
      true,
    );
    const ejemplo = ejemploSistemaPuntos(PUNTOS_POR_DEFECTO);
    assert.match(ejemplo.victoria, /suma 3/);
    assert.match(ejemplo.empate, /suma 2/);
  });

  it('explica el desempate con el orden real y arma el aviso', () => {
    assert.deepEqual(CRITERIOS_DESEMPATE_CLASIFICACION, [
      'Más puntos.',
      'Si hay empate a puntos, más partidos jugados.',
      'Si también coinciden los partidos jugados, el nombre en orden alfabético.',
    ]);
    assert.equal(
      claveAvisoSistemaPuntos('user-1', 9),
      'futbolegas.avisoSistemaPuntos.user-1.9',
    );
    assert.equal(
      textoAvisoSistemaPuntos(PUNTOS_CLASICO, 'Temporada 26/27'),
      'Nuevo sistema de puntos: Victoria 3 · Empate 1 · Derrota 0. La clasificación de la Temporada 26/27 se ha recalculado.',
    );
  });
});

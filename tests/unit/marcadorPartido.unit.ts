import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encabezadoInscripcion } from '../../src/lib/inscripcionPartido.ts';
import {
  ETIQUETA_RESULTADO_PENDIENTE,
  MARCADOR_SIN_RESULTADO,
  SEPARADOR_GOLES,
  ariaMarcador,
  golesMarcador,
  ladoMarcador,
  lineaMarcador,
  tieneResultadoGuardado,
} from '../../src/lib/marcadorPartido.ts';

const AHORA = new Date('2026-12-02T12:00:00Z');
const FECHA = '2026-12-04T21:30:00';

describe('lineaMarcador', () => {
  it('une la fecha del próximo partido con el nombre de temporada que reciba', () => {
    const cuando = encabezadoInscripcion(FECHA, AHORA)?.cuando;
    assert.ok(cuando);
    assert.equal(lineaMarcador(FECHA, 'Copa Norte', AHORA), `${cuando} · Copa Norte`);
    assert.equal(lineaMarcador(FECHA, '  Copa Norte  ', AHORA), `${cuando} · Copa Norte`);
    assert.equal(lineaMarcador(FECHA, '   ', AHORA), cuando);
    assert.equal(lineaMarcador(FECHA, null, AHORA), cuando);
  });

  it('sin fecha válida solo conserva la temporada', () => {
    assert.equal(lineaMarcador('no-es-fecha', 'Copa Norte', AHORA), 'Copa Norte');
    assert.equal(lineaMarcador('', null, AHORA), '');
  });
});

describe('marcador', () => {
  it('nombra los goles con coma y no con el guion visual', () => {
    assert.equal(ariaMarcador('Costa', 5, 'Duna', 3), 'Costa 5, Duna 3');
    assert.equal(ariaMarcador(' Costa ', 0, ' Duna ', 0), 'Costa 0, Duna 0');
    assert.equal(SEPARADOR_GOLES, '\u2013');
    assert.equal(ariaMarcador('Costa', 5, 'Duna', 3).includes(SEPARADOR_GOLES), false);
  });

  it('sin resultado no inventa un marcador', () => {
    assert.equal(
      ariaMarcador('Costa', null, 'Duna', null),
      `Costa contra Duna, ${ETIQUETA_RESULTADO_PENDIENTE.toLocaleLowerCase('es')}`,
    );
    assert.equal(MARCADOR_SIN_RESULTADO, '\u2013 vs \u2013');
    assert.equal(golesMarcador(null), null);
    assert.equal(golesMarcador(-1), null);
    assert.equal(golesMarcador(2.5), null);
    assert.equal(golesMarcador(0), 0);
  });

  it('tiene resultado solo cuando los dos marcadores están guardados', () => {
    assert.equal(tieneResultadoGuardado(2, 7), true);
    assert.equal(tieneResultadoGuardado(0, 0), true);
    assert.equal(tieneResultadoGuardado(null, null), false);
    assert.equal(tieneResultadoGuardado(null, 1), false);
    assert.equal(tieneResultadoGuardado(1, null), false);
    assert.equal(tieneResultadoGuardado(undefined, undefined), false);
  });

  it('marca ganador, empate o pendiente', () => {
    assert.equal(ladoMarcador(2, 1), 'equipo1');
    assert.equal(ladoMarcador(1, 4), 'equipo2');
    assert.equal(ladoMarcador(1, 1), 'empate');
    assert.equal(ladoMarcador(null, null), 'pendiente');
    assert.equal(ladoMarcador(null, 1), 'pendiente');
    assert.equal(ladoMarcador(1, null), 'pendiente');
  });
});

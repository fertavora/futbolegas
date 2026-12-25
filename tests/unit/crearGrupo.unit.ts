import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PARES_CAMISETAS,
  PRESETS_CUPO,
  cupoTitularesValido,
  horaParaInput,
  parseAltaGrupo,
  parseCupoTitulares,
  proximaFechaHabitual,
  slugUnico,
} from '../../src/lib/crearGrupo.ts';

describe('creación de grupo', () => {
  it('acepta presets y un cupo par entre 4 y 22', () => {
    assert.equal(PARES_CAMISETAS[0].id, 'negro-blanco');
    assert.equal(PRESETS_CUPO.find((item) => item.id === '8')?.cupo, 16);
    assert.equal(cupoTitularesValido(10), true);
    assert.equal(cupoTitularesValido(15), false);
    assert.equal(parseCupoTitulares('14'), 14);
    assert.equal(parseCupoTitulares(3), null);
  });

  it('desambigua el slug si ya existe', () => {
    assert.equal(slugUnico('pena-los-amigos', []), 'pena-los-amigos');
    assert.equal(slugUnico('pena-los-amigos', ['pena-los-amigos']), 'pena-los-amigos-2');
  });

  it('exige nombre, cupo y dos camisetas', () => {
    const ok = parseAltaGrupo({
      nombre: 'Peña Los Amigos',
      cupo_titulares: 16,
      camisetas: PARES_CAMISETAS[0].camisetas,
      dia_semana: 'martes',
      hora_habitual: '21:30',
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.value.slug, 'pena-los-amigos');
      assert.equal(ok.value.cupo_titulares, 16);
    }
    assert.equal(parseAltaGrupo({ nombre: 'A', cupo_titulares: 16, camisetas: PARES_CAMISETAS[0].camisetas }).ok, false);
  });

  it('precarga la hora habitual y el próximo día', () => {
    assert.equal(horaParaInput('20:00:00'), '20:00');
    assert.equal(horaParaInput(null), '21:30');
    const martes = proximaFechaHabitual('martes', new Date('2026-12-22T12:00:00'));
    assert.equal(martes?.getDay(), 2);
  });
});

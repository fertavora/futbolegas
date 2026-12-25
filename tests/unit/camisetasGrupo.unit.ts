import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CAMISETAS_SIN_COLORES,
  esSinColores,
  minimoCamisetas,
  PALETA_CAMISETAS,
  parseCamisetaUpdate,
} from '../../src/lib/camisetasGrupo.ts';
import { bordeCamiseta, BORDE_CAMISETA_BLANCO } from '../../src/lib/colorEquipo.ts';
import { cupoTitularesDeGrupo, textoCupoLleno } from '../../src/lib/cupoTitulares.ts';

describe('camisetas del grupo', () => {
  it('pide al menos dos equipaciones y acepta paleta o hex', () => {
    assert.equal(minimoCamisetas(2), true);
    assert.equal(minimoCamisetas(1), false);
    assert.ok(PALETA_CAMISETAS.length >= 6);
    const ok = parseCamisetaUpdate({ nombre: 'Blanco', color: '#FFFFFF' });
    assert.equal(ok.ok, true);
    assert.equal(parseCamisetaUpdate({ color: 'rojo' }).ok, false);
  });

  it('pone borde a las camisetas claras y usa el cupo del grupo', () => {
    assert.equal(bordeCamiseta('#FFFFFF'), BORDE_CAMISETA_BLANCO);
    assert.equal(bordeCamiseta('#F4F4F5'), BORDE_CAMISETA_BLANCO);
    assert.equal(cupoTitularesDeGrupo(10), 10);
    assert.equal(textoCupoLleno(10), 'Las 10 plazas de titular están cubiertas');
  });

  it('sin colores equivale a negro y blanco', () => {
    assert.equal(esSinColores(CAMISETAS_SIN_COLORES), true);
    assert.equal(esSinColores([{ color: '#FFFFFF' }, { color: '#18181B' }]), true);
    assert.equal(esSinColores([{ color: '#FFFFFF' }, { color: '#F97316' }]), false);
  });
});

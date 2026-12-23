import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BORDE_CAMISETA_BLANCO, BORDE_CAMISETA_OSCURO, bordeCamiseta, colorEquipo, colorTexto, colorTextoSobre, contrasteSobreBlanco, ordenarEquiposPorId, oscurecerColor, rutaCamiseta } from '../../src/lib/colorEquipo.ts';

describe('color de equipo', () => {
  it('acepta un hex y cae en el gris neutro si no lo es', () => {
    assert.equal(colorEquipo('#F4F4F5'), '#f4f4f5');
    assert.equal(colorEquipo('#F97316'), '#f97316');
    assert.equal(colorEquipo('rosa'), '#6b7280');
    assert.equal(colorEquipo('naranja'), '#6b7280');
    assert.equal(colorEquipo(''), '#6b7280');
    assert.equal(colorEquipo('   '), '#6b7280');
    assert.equal(colorEquipo('#fff'), '#6b7280');
    assert.equal(colorEquipo('#F9731'), '#6b7280');
    assert.equal(colorEquipo('no-es-un-color'), '#6b7280');
    assert.equal(colorEquipo(null), '#6b7280');
    assert.equal(colorEquipo(undefined), '#6b7280');
  });

  it('oscurece un 35 % y el blanco lleva el borde gris fijo', () => {
    assert.equal(oscurecerColor('#F97316', 0.35), '#a24b0e');
    assert.equal(bordeCamiseta('#F97316'), '#a24b0e');
    assert.equal(bordeCamiseta('#FFFFFF'), BORDE_CAMISETA_BLANCO);
    assert.equal(bordeCamiseta('#ffffff'), '#9CA3AF');
    assert.equal(bordeCamiseta('#18181B'), BORDE_CAMISETA_OSCURO);
    assert.equal(bordeCamiseta('#000000'), BORDE_CAMISETA_OSCURO);
    assert.equal(bordeCamiseta(''), oscurecerColor('#6b7280', 0.35));
    assert.equal(bordeCamiseta(null), '#464a53');
    assert.equal(bordeCamiseta('naranja'), '#464a53');
    assert.equal(bordeCamiseta('#xyzxyz'), '#464a53');
  });

  it('oscurece solo lo justo para 4,5:1 sobre blanco y no toca los que ya cumplen', () => {
    assert.equal(colorTexto('#cc379b'), '#cc379b');
    assert.equal(colorTexto('#b2cf01'), '#6d7e01');
    assert.ok(contrasteSobreBlanco('#cc379b') >= 4.5);
    assert.ok(contrasteSobreBlanco('#6d7e01') >= 4.5);
    const claros = ['#b2cf01', '#ffffff', '#ffff00', '#fde047', '#84cc16', '#22d3ee'];
    const yaCumplen = ['#cc379b', '#6b7280', '#18181b', '#000000', '#111111'];
    for (const hex of claros) {
      const texto = colorTexto(hex);
      assert.ok(contrasteSobreBlanco(texto) >= 4.5, `${hex} → ${texto}`);
      assert.notEqual(texto, hex);
    }
    for (const hex of yaCumplen) {
      assert.equal(colorTexto(hex), colorEquipo(hex));
      assert.ok(contrasteSobreBlanco(hex) >= 4.5);
    }
  });

  it('elige el texto que más contrasta con la camiseta', () => {
    assert.equal(colorTextoSobre('#18181b'), '#ffffff');
    assert.equal(colorTextoSobre('#f4f4f5'), '#111111');
    assert.equal(colorTextoSobre('#ffffff'), '#111111');
    assert.equal(colorTextoSobre('#000000'), '#ffffff');
  });

  it('ordena por id de equipo y no por nombre', () => {
    const ordenados = ordenarEquiposPorId([
      { id: 4, nombre: 'Alfa', color: '#18181b' },
      { id: 3, nombre: 'Zeta', color: '#f4f4f5' },
    ]);
    assert.deepEqual(ordenados.map((equipo) => equipo.id), [3, 4]);
  });

  it('acepta un PNG de /public y rechaza una ruta arbitraria', () => {
    assert.equal(rutaCamiseta('/rosa.png'), '/rosa.png');
    assert.equal(rutaCamiseta('  /amarillo.png  '), '/amarillo.png');
    assert.equal(rutaCamiseta(null), null);
    assert.equal(rutaCamiseta('rosa.png'), null);
    assert.equal(rutaCamiseta('/../secreto.png'), null);
    assert.equal(rutaCamiseta('https://example.com/rosa.png'), null);
  });
});

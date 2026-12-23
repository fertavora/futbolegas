import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EMAIL_DEMO_POR_DEFECTO, esCuentaDemo, slugGrupoDemo } from '../../src/lib/demo.ts';

describe('cuenta demo', () => {
  it('reconoce solo el email de demostración', () => {
    assert.equal(esCuentaDemo(EMAIL_DEMO_POR_DEFECTO), true);
    assert.equal(esCuentaDemo('Demo@Futbolegas.com'), true);
    assert.equal(esCuentaDemo('jugador1@futbolegas.com'), false);
    assert.equal(esCuentaDemo(null), false);
  });

  it('usa el slug del grupo de ejemplo por defecto', () => {
    assert.equal(slugGrupoDemo(), 'ex-compis-uni');
  });
});

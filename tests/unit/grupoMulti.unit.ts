import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  confirmacionEliminarGrupo,
  destinoInicio,
  destinoLegado,
  esRutaLegadoGrupo,
  hrefEnGrupo,
  hrefGrupo,
  puedeAdministrarGrupo,
  puedeEditarGrupo,
  urlAvisoGrupo,
  rutaSinGrupo,
  slugDesdeRuta,
  slugGrupoValido,
} from '../../src/lib/grupo.ts';
import { permisosDeCuenta } from '../../src/lib/roles.ts';

describe('slug de grupo', () => {
  it('acepta kebab-case y rechaza el resto', () => {
    assert.equal(slugGrupoValido('ex-compis-uni'), true);
    assert.equal(slugGrupoValido('compis-trabajo'), true);
    assert.equal(slugGrupoValido('AB'), false);
    assert.equal(slugGrupoValido('con espacio'), false);
    assert.equal(slugGrupoValido('-mal'), false);
    assert.equal(slugGrupoValido('a'), false);
  });
});

describe('rutas con grupo', () => {
  it('arma /g/slug y lee el slug de la ruta', () => {
    assert.equal(hrefGrupo('ex-compis-uni'), '/g/ex-compis-uni');
    assert.equal(hrefGrupo('ex-compis-uni', '/clasificacion'), '/g/ex-compis-uni/clasificacion');
    assert.equal(hrefEnGrupo('ex-compis-uni', '/proximoPartido'), '/g/ex-compis-uni/proximoPartido');
    assert.equal(hrefEnGrupo(null, '/proximoPartido'), '/proximoPartido');
    assert.equal(urlAvisoGrupo('compis-trabajo', '/partidoDetalle/9'), '/g/compis-trabajo/partidoDetalle/9');
    assert.equal(urlAvisoGrupo('compis-trabajo', '/administracion'), '/g/compis-trabajo/administracion');
    assert.equal(urlAvisoGrupo(null, '/proximoPartido'), '/proximoPartido');
    assert.equal(slugDesdeRuta('/g/compis-trabajo/partidos'), 'compis-trabajo');
    assert.equal(slugDesdeRuta('/clasificacion'), null);
    assert.equal(rutaSinGrupo('/g/ex-compis-uni/mi-perfil'), '/mi-perfil');
    assert.equal(rutaSinGrupo('/g/ex-compis-uni'), '/');
  });

  it('redirige las rutas antiguas al grupo activo', () => {
    assert.equal(esRutaLegadoGrupo('/clasificacion'), true);
    assert.equal(esRutaLegadoGrupo('/reglas'), true);
    assert.equal(esRutaLegadoGrupo('/administracion/invitaciones'), true);
    assert.equal(esRutaLegadoGrupo('/configuracion'), true);
    assert.equal(esRutaLegadoGrupo('/g/ex-compis-uni/clasificacion'), false);
    assert.equal(destinoLegado('/partidos', 'temporadaId=2', 'ex-compis-uni'), '/g/ex-compis-uni/partidos?temporadaId=2');
    assert.equal(destinoLegado('/configuracion', '', 'ex-compis-uni'), '/g/ex-compis-uni/administracion');
    assert.equal(destinoLegado('/reglas', '', 'ex-compis-uni'), '/g/ex-compis-uni/reglas');
    assert.equal(destinoLegado('/resumen', '', 'ex-compis-uni'), '/g/ex-compis-uni');
  });
});

describe('destino de inicio', () => {
  it('entra al único grupo, al último visitado o a mis-grupos', () => {
    assert.equal(destinoInicio({ grupos: [] }), '/mis-grupos');
    assert.equal(destinoInicio({ grupos: [{ slug: 'ex-compis-uni' }] }), '/g/ex-compis-uni');
    assert.equal(
      destinoInicio({
        grupos: [{ slug: 'ex-compis-uni' }, { slug: 'compis-trabajo' }],
        ultimoSlug: 'compis-trabajo',
      }),
      '/g/compis-trabajo',
    );
    assert.equal(
      destinoInicio({
        grupos: [{ slug: 'ex-compis-uni' }, { slug: 'compis-trabajo' }],
        ultimoSlug: 'otro',
      }),
      '/g/ex-compis-uni',
    );
  });
});

describe('permisos de grupo', () => {
  it('distingue admin de grupo, jugador y superadmin', () => {
    assert.equal(puedeAdministrarGrupo({ superadmin: true, rol: 'jugador' }), true);
    assert.equal(puedeAdministrarGrupo({ superadmin: false, rol: 'admin' }), true);
    assert.equal(puedeAdministrarGrupo({ superadmin: false, rol: 'jugador' }), false);
    assert.equal(puedeAdministrarGrupo({ superadmin: false, rol: null }), false);
  });

  it('puedeEditarGrupo sigue el rol del grupo en contexto', () => {
    assert.equal(puedeEditarGrupo(null), false);
    assert.equal(puedeEditarGrupo({ superadmin: false, grupo: null }), false);
    assert.equal(puedeEditarGrupo({ superadmin: false, grupo: { rol: 'jugador' } }), false);
    assert.equal(puedeEditarGrupo({ superadmin: false, grupo: { rol: 'admin' } }), true);
    assert.equal(puedeEditarGrupo({ superadmin: true, grupo: { rol: 'jugador' } }), true);
  });

  it('el superadmin de cuenta sigue siendo admin global', () => {
    assert.deepEqual(
      permisosDeCuenta({ superAdmin: true, jugadorId: null, esAdminFicha: false }),
      { isSuperAdmin: true, isAdmin: true, isPlayer: false, jugadorId: null },
    );
  });

  it('borrar un grupo exige escribir el nombre', () => {
    assert.equal(confirmacionEliminarGrupo('Ex-compis Uni', 'Ex-compis Uni'), true);
    assert.equal(confirmacionEliminarGrupo('Ex-compis Uni', 'otro'), false);
    assert.equal(confirmacionEliminarGrupo('Ex-compis Uni', '  Ex-compis Uni  '), true);
  });
});

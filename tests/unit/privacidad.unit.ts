import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  destinoLoginSinSesion,
  esApiProtegida,
  esRutaPublicaSinSesion,
  pantallaLoginPara,
  respuestaApiSinSesion,
} from '../../src/lib/privacidad.ts';

describe('privacidad sin sesión', () => {
  it('deja públicas solo las pantallas de acceso', () => {
    assert.equal(esRutaPublicaSinSesion('/acceso-jugadores'), true);
    assert.equal(esRutaPublicaSinSesion('/login'), true);
    assert.equal(esRutaPublicaSinSesion('/auth/callback'), true);
    assert.equal(esRutaPublicaSinSesion('/api/auth/prueba'), true);
    assert.equal(esRutaPublicaSinSesion('/invitacion/abc'), true);
    assert.equal(esRutaPublicaSinSesion('/unirme/abc'), true);
    assert.equal(esRutaPublicaSinSesion('/registro'), true);
    assert.equal(esRutaPublicaSinSesion('/api/unirme/abc'), true);
    assert.equal(esRutaPublicaSinSesion('/crear-grupo'), false);
    assert.equal(esRutaPublicaSinSesion('/g/ex-compis-uni/configuracion'), false);
    assert.equal(esRutaPublicaSinSesion('/demo'), true);
    assert.equal(esRutaPublicaSinSesion('/demo/salir'), true);
    assert.equal(esRutaPublicaSinSesion('/'), false);
    assert.equal(esRutaPublicaSinSesion('/clasificacion'), false);
    assert.equal(esRutaPublicaSinSesion('/g/ex-compis-uni/partidos'), false);
    assert.equal(esRutaPublicaSinSesion('/mis-grupos'), false);
    assert.equal(esRutaPublicaSinSesion('/superadmin'), false);
    assert.equal(esRutaPublicaSinSesion('/mi-perfil'), false);
    assert.equal(esRutaPublicaSinSesion('/reglas'), false);
  });

  it('redirige al login conservando un next interno', () => {
    assert.equal(destinoLoginSinSesion('/clasificacion'), '/acceso-jugadores?next=%2Fclasificacion');
    assert.equal(destinoLoginSinSesion('/administracion'), '/acceso-jugadores?next=%2Fadministracion');
    assert.equal(pantallaLoginPara('/administracion'), '/acceso-jugadores');
    assert.equal(pantallaLoginPara('/armarEquipos/1'), '/acceso-jugadores');
    assert.equal(pantallaLoginPara('/superadmin'), '/login');
    assert.equal(destinoLoginSinSesion('/superadmin'), '/login?next=%2Fsuperadmin');
    assert.equal(destinoLoginSinSesion('https://evil.example'), '/acceso-jugadores');
  });

  it('marca las APIs de liga como protegidas y responde 401', () => {
    assert.equal(esApiProtegida('/api/clasificacion'), true);
    assert.equal(esApiProtegida('/api/jugadores'), true);
    assert.equal(esApiProtegida('/api/partidos'), true);
    assert.equal(esApiProtegida('/api/auth/prueba'), false);
    assert.equal(esApiProtegida('/api/unirme/abc'), false);
    assert.equal(esApiProtegida('/api/grupos'), true);
    assert.deepEqual(respuestaApiSinSesion(), { error: 'Unauthorized' });
  });
});

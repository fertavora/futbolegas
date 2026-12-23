import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  campoDeRelacion,
  coordsDesdeMapsUrl,
  destinoComoLlegar,
  parseCampoEntrada,
  parseCampoId,
  urlComoLlegar,
  urlMapaEmbebido,
} from '../../src/lib/camposGrupo.ts';

describe('campos del grupo', () => {
  it('arma el destino con coordenadas, si no con la dirección', () => {
    assert.equal(destinoComoLlegar({
      nombre: 'Municipal',
      direccion: 'Calle Mayor 1',
      lat: 40.4,
      lng: -3.7,
      google_maps_url: null,
    }), '40.4,-3.7');
    assert.equal(destinoComoLlegar({
      nombre: 'Municipal',
      direccion: 'Calle Mayor 1',
      lat: null,
      lng: null,
      google_maps_url: null,
    }), 'Calle Mayor 1');
  });

  it('abre indicaciones de Google Maps y un embed sin API key', () => {
    const campo = {
      nombre: 'Municipal',
      direccion: 'Calle Mayor 1',
      lat: 40.4168,
      lng: -3.7038,
      google_maps_url: null,
    };
    assert.equal(
      urlComoLlegar(campo),
      'https://www.google.com/maps/dir/?api=1&destination=40.4168%2C-3.7038',
    );
    assert.match(urlMapaEmbebido(campo), /^https:\/\/maps\.google\.com\/maps\?q=/);
    assert.match(urlMapaEmbebido(campo), /output=embed/);
    assert.doesNotMatch(urlMapaEmbebido(campo), /key=/);
  });

  it('lee coordenadas de un enlace de Maps', () => {
    assert.deepEqual(
      coordsDesdeMapsUrl('https://www.google.com/maps/@40.4168,-3.7038,17z'),
      { lat: 40.4168, lng: -3.7038 },
    );
    assert.deepEqual(
      coordsDesdeMapsUrl('https://maps.google.com/?q=41.38,2.17'),
      { lat: 41.38, lng: 2.17 },
    );
  });

  it('valida el alta y el id opcional', () => {
    const ok = parseCampoEntrada({
      nombre: 'Polideportivo',
      direccion: 'Av. del Parque 8',
      google_maps_url: 'https://www.google.com/maps/@40.4,-3.7,16z',
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.value.lat, 40.4);
      assert.equal(ok.value.lng, -3.7);
    }
    assert.equal(parseCampoEntrada({ nombre: 'A' }).ok, false);
    assert.equal(parseCampoId(undefined), undefined);
    assert.equal(parseCampoId(null), null);
    assert.equal(parseCampoId(12), 12);
    assert.equal(parseCampoId('x'), undefined);
  });

  it('acepta el campo embebido aunque no traiga grupo_id', () => {
    const campo = campoDeRelacion({
      id: 4,
      nombre: 'Municipal',
      direccion: 'Calle Mayor 1',
      lat: 40.4,
      lng: -3.7,
    });
    assert.equal(campo?.id, 4);
    assert.equal(campo?.nombre, 'Municipal');
  });
});

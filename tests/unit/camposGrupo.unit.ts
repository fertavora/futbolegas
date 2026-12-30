import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  campoDeRelacion,
  continuarDesdeConsentimiento,
  coordsDesdeMapsUrl,
  coordsDesdePreviewMaps,
  destinoComoLlegar,
  idLugarMaps,
  parseCampoEntrada,
  parseCampoId,
  urlComoLlegar,
  urlMapaEmbebido,
  urlPreviewLugarMaps,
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
    const embed = urlMapaEmbebido(campo, '');
    assert.ok(embed);
    assert.match(embed, /^https:\/\/maps\.google\.com\/maps\?q=/);
    assert.match(embed, /output=embed/);
    assert.doesNotMatch(embed, /key=/);
    const oficial = urlMapaEmbebido(campo, 'clave-de-prueba');
    assert.ok(oficial);
    assert.match(oficial, /^https:\/\/www\.google\.com\/maps\/embed\/v1\/place\?key=clave-de-prueba&q=40\.4168%2C-3\.7038/);
    assert.doesNotMatch(oficial, /output=embed/);
    assert.equal(urlMapaEmbebido({ lat: null, lng: null }, 'clave-de-prueba'), null);
    assert.equal(urlMapaEmbebido({ lat: null, lng: null }), null);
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
    assert.deepEqual(
      coordsDesdeMapsUrl('https://www.google.com/maps/place/Campo/@40.4,-3.7,17z/data=!3d40.41!4d-3.71'),
      { lat: 40.4, lng: -3.7 },
    );
    assert.deepEqual(
      coordsDesdeMapsUrl('https://www.google.com/maps?q=40.4168%2C-3.7038'),
      { lat: 40.4168, lng: -3.7038 },
    );
    assert.equal(coordsDesdeMapsUrl('https://maps.app.goo.gl/abc123'), null);
    assert.equal(
      idLugarMaps('https://www.google.com/maps/place/Campo/data=!4m2!3m1!1s0xabc:0xdef'),
      '0xabc:0xdef',
    );
    assert.deepEqual(
      coordsDesdePreviewMaps(')]}\'\n[null,null,null,null,[[1000,-3.7038,40.4168]'),
      { lat: 40.4168, lng: -3.7038 },
    );
    assert.equal(
      continuarDesdeConsentimiento('https://consent.google.com/ml?continue=https://www.google.com/maps/@40.4,-3.7,16z'),
      'https://www.google.com/maps/@40.4,-3.7,16z',
    );
    assert.match(urlPreviewLugarMaps('0xabc:0xdef') ?? '', /^https:\/\/www\.google\.com\/maps\/preview\/place\?/);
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
    assert.equal(parseCampoEntrada({
      nombre: 'Polideportivo',
      google_maps_url: 'https://example.com/maps/@40.4,-3.7,16z',
    }).ok, false);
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

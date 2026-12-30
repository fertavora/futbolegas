import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ERROR_ENLACE_MAPS, ERROR_UBICACION_MAPS, urlMapsPermitida } from '../../src/lib/camposGrupo.ts';
import {
  completarUbicacionCampo,
  MAX_SALTOS_MAPS,
  resolverCoordsMapsUrl,
  type FetchMaps,
} from '../../src/lib/resolverMapsUrl.ts';

function respuesta(status: number, location?: string): Response {
  const headers = new Headers();
  if (location) headers.set('location', location);
  return new Response(null, { status, headers });
}

describe('lista blanca de Google Maps', () => {
  it('acepta los hosts de Maps y rechaza el resto', () => {
    assert.equal(urlMapsPermitida('https://maps.app.goo.gl/abc'), true);
    assert.equal(urlMapsPermitida('https://goo.gl/maps/abc'), true);
    assert.equal(urlMapsPermitida('https://maps.google.com/?q=40.4,-3.7'), true);
    assert.equal(urlMapsPermitida('https://google.com/maps/@40.4,-3.7,17z'), true);
    assert.equal(urlMapsPermitida('https://www.google.com/maps/place/Campo'), true);
    assert.equal(urlMapsPermitida('https://www.google.com/search?q=campo'), false);
    assert.equal(urlMapsPermitida('https://google.com/'), false);
    assert.equal(urlMapsPermitida('http://maps.app.goo.gl/abc'), false);
    assert.equal(urlMapsPermitida('https://evil.example/maps'), false);
    assert.equal(urlMapsPermitida('https://maps.google.com.evil.example/'), false);
    assert.equal(urlMapsPermitida('https://user:pass@maps.google.com/?q=1,2'), false);
    assert.equal(urlMapsPermitida('https://maps.google.com:8443/?q=1,2'), false);
  });
});

describe('resolverCoordsMapsUrl', () => {
  it('lee coordenadas de la URL larga sin pedir red', async () => {
    let llamadas = 0;
    const fetchImpl: FetchMaps = async () => {
      llamadas += 1;
      throw new Error('no debería pedir red');
    };
    assert.deepEqual(
      await resolverCoordsMapsUrl('https://www.google.com/maps/@40.4168,-3.7038,17z', fetchImpl),
      { lat: 40.4168, lng: -3.7038 },
    );
    assert.equal(llamadas, 0);
  });

  it('sigue un enlace corto hasta la URL larga', async () => {
    const pedidas: string[] = [];
    const fetchImpl: FetchMaps = async (url, init) => {
      pedidas.push(url);
      assert.equal(init.redirect, 'manual');
      if (url === 'https://maps.app.goo.gl/corto') {
        return respuesta(302, 'https://www.google.com/maps/place/Campo/@41.38,2.17,16z');
      }
      throw new Error(`host inesperado ${url}`);
    };
    assert.deepEqual(
      await resolverCoordsMapsUrl('https://maps.app.goo.gl/corto', fetchImpl),
      { lat: 41.38, lng: 2.17 },
    );
    assert.deepEqual(pedidas, ['https://maps.app.goo.gl/corto']);
  });

  it('no pide un Location fuera de la lista blanca', async () => {
    const pedidas: string[] = [];
    const fetchImpl: FetchMaps = async (url) => {
      pedidas.push(url);
      if (url === 'https://maps.app.goo.gl/malo') {
        return respuesta(302, 'https://evil.example/steal');
      }
      throw new Error(`no debe pedir ${url}`);
    };
    assert.equal(await resolverCoordsMapsUrl('https://maps.app.goo.gl/malo', fetchImpl), null);
    assert.deepEqual(pedidas, ['https://maps.app.goo.gl/malo']);
  });

  it('rechaza la URL inicial si el host no es de Maps y no llama a fetch', async () => {
    let llamadas = 0;
    const fetchImpl: FetchMaps = async () => {
      llamadas += 1;
      return respuesta(200);
    };
    assert.equal(await resolverCoordsMapsUrl('https://evil.example/maps/@1,2', fetchImpl), null);
    assert.equal(llamadas, 0);
  });

  it('corta al superar el máximo de saltos', async () => {
    const pedidas: string[] = [];
    const fetchImpl: FetchMaps = async (url) => {
      pedidas.push(url);
      const n = Number(url.split('/').pop());
      return respuesta(302, `https://maps.app.goo.gl/${n + 1}`);
    };
    assert.equal(await resolverCoordsMapsUrl('https://maps.app.goo.gl/0', fetchImpl), null);
    assert.equal(pedidas.length, MAX_SALTOS_MAPS + 1);
    assert.equal(pedidas.at(-1), `https://maps.app.goo.gl/${MAX_SALTOS_MAPS}`);
  });

  it('resuelve un Location relativo sobre el mismo host permitido', async () => {
    const fetchImpl: FetchMaps = async (url) => {
      if (url.startsWith('https://maps.google.com/corto')) {
        return respuesta(302, '/maps?q=40.4,-3.7');
      }
      throw new Error(`no debe pedir ${url}`);
    };
    assert.deepEqual(
      await resolverCoordsMapsUrl('https://maps.google.com/corto', fetchImpl),
      { lat: 40.4, lng: -3.7 },
    );
  });

  it('lee continue de consent.google.com sin pedir ese host', async () => {
    const pedidas: string[] = [];
    const fetchImpl: FetchMaps = async (url) => {
      pedidas.push(url);
      if (url === 'https://maps.app.goo.gl/consent') {
        return respuesta(302, 'https://consent.google.com/ml?continue=https://www.google.com/maps/@40.4,-3.7,16z');
      }
      throw new Error(`no debe pedir ${url}`);
    };
    assert.deepEqual(
      await resolverCoordsMapsUrl('https://maps.app.goo.gl/consent', fetchImpl),
      { lat: 40.4, lng: -3.7 },
    );
    assert.deepEqual(pedidas, ['https://maps.app.goo.gl/consent']);
  });

  it('saca coordenadas del preview cuando la URL larga solo trae el id del sitio', async () => {
    const pedidas: string[] = [];
    const fetchImpl: FetchMaps = async (url) => {
      pedidas.push(url);
      if (url === 'https://maps.app.goo.gl/sitio') {
        return respuesta(302, 'https://www.google.com/maps/place/Campo/data=!4m2!3m1!1s0xabc:0xdef');
      }
      if (url.includes('/maps/preview/place')) {
        return new Response(')]}\'\n[null,null,null,null,[[1000,-3.7038,40.4168]', { status: 200 });
      }
      if (url.startsWith('https://www.google.com/maps/place/Campo')) {
        return new Response('<html></html>', { status: 200 });
      }
      throw new Error(`host inesperado ${url}`);
    };
    assert.deepEqual(
      await resolverCoordsMapsUrl('https://maps.app.goo.gl/sitio', fetchImpl),
      { lat: 40.4168, lng: -3.7038 },
    );
    assert.equal(pedidas.some((url) => url.includes('consent.google.com')), false);
    assert.equal(pedidas.some((url) => url.includes('/maps/preview/place')), true);
  });
});

describe('completarUbicacionCampo', () => {
  it('guarda lat/lng cuando el enlace corto se resuelve', async () => {
    const fetchImpl: FetchMaps = async () => (
      respuesta(302, 'https://www.google.com/maps/@40.4,-3.7,16z')
    );
    const resultado = await completarUbicacionCampo({
      nombre: 'Municipal',
      direccion: null,
      lat: null,
      lng: null,
      google_maps_url: 'https://maps.app.goo.gl/corto',
      notas: null,
    }, fetchImpl);
    assert.equal(resultado.ok, true);
    if (resultado.ok) {
      assert.equal(resultado.value.lat, 40.4);
      assert.equal(resultado.value.lng, -3.7);
    }
  });

  it('no guarda si el enlace no trae ubicación', async () => {
    const fetchImpl: FetchMaps = async () => respuesta(200);
    const resultado = await completarUbicacionCampo({
      nombre: 'Municipal',
      direccion: null,
      lat: 1,
      lng: 2,
      google_maps_url: 'https://maps.app.goo.gl/sin-coords',
      notas: null,
    }, fetchImpl);
    assert.equal(resultado.ok, false);
    if (!resultado.ok) assert.equal(resultado.error, ERROR_UBICACION_MAPS);
  });

  it('rechaza un host ajeno con el error de enlace', async () => {
    const resultado = await completarUbicacionCampo({
      nombre: 'Municipal',
      direccion: null,
      lat: null,
      lng: null,
      google_maps_url: 'https://example.com/mapa',
      notas: null,
    }, async () => respuesta(200));
    assert.equal(resultado.ok, false);
    if (!resultado.ok) assert.equal(resultado.error, ERROR_ENLACE_MAPS);
  });
});

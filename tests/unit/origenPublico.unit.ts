import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { origenPublico } from '../../src/lib/origenPublico.ts';

const INTERNO = 'http://0.0.0.0:6300/auth/callback?prueba=1';

function peticion(url: string, headers?: Record<string, string>): Request {
  return new Request(url, headers ? { headers } : undefined);
}

describe('origen público del callback', () => {
  it('usa el primer x-forwarded-host y x-forwarded-proto', () => {
    const origen = origenPublico(peticion(INTERNO, {
      'x-forwarded-host': ' qa.example.com , interno:6300',
      'x-forwarded-proto': ' HTTPS , http',
    }));
    assert.equal(origen, 'https://qa.example.com');
    assert.equal(
      origenPublico(peticion(INTERNO, {
        'x-forwarded-host': '[::1]:6300',
        'x-forwarded-proto': 'http',
      })),
      'http://[::1]:6300',
    );
  });

  it('sin cabeceras de proxy conserva el origen de la petición', () => {
    assert.equal(
      origenPublico(peticion('http://localhost:6300/auth/callback')),
      'http://localhost:6300',
    );
  });

  it('sin x-forwarded-host usa host y, si el protocolo no es http o https, el de la url', () => {
    assert.equal(
      origenPublico(peticion(INTERNO, {
        host: 'qa.example.com',
        'x-forwarded-proto': 'ftp',
      })),
      'http://qa.example.com',
    );
  });

  it('un host no válido vuelve al origen de la petición y no al de host', () => {
    const casos = [
      'evil.example/phishing',
      'evil.example\\phishing',
      'usuario@evil.example',
      'evil example',
      'evil.example?x=1',
      'evil.example#hash',
      'evil.example%2f',
      '<script>',
      'evil.example:0',
      'evil.example:65536',
      '[::1',
    ];
    for (const host of casos) {
      assert.equal(
        origenPublico(peticion(INTERNO, {
          'x-forwarded-host': host,
          'x-forwarded-proto': 'https',
          host: 'qa.example.com',
        })),
        'http://0.0.0.0:6300',
        host,
      );
    }
  });
});

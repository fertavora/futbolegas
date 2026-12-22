import assert from 'node:assert/strict';
import http from 'node:http';
import { afterEach, describe, it } from 'node:test';
import {
  cabecerasDeApp,
  ORIGEN_QA,
  peticionUnaVez,
} from '../helpers/peticionUnaVez.ts';

const envPrevio = {
  QA_BASIC_AUTH_USER: process.env.QA_BASIC_AUTH_USER,
  QA_BASIC_AUTH_PASSWORD: process.env.QA_BASIC_AUTH_PASSWORD,
  VERCEL_AUTOMATION_BYPASS_SECRET: process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
};

afterEach(() => {
  restaurar('QA_BASIC_AUTH_USER');
  restaurar('QA_BASIC_AUTH_PASSWORD');
  restaurar('VERCEL_AUTOMATION_BYPASS_SECRET');
});

function restaurar(nombre: keyof typeof envPrevio) {
  const valor = envPrevio[nombre];
  if (valor === undefined) delete process.env[nombre];
  else process.env[nombre] = valor;
}

function escuchar(keepAliveTimeout: number) {
  const conexiones: number[] = [];
  let siguientes = 0;
  const server = http.createServer((req, res) => {
    const trozos: Buffer[] = [];
    req.on('data', (trozo: Buffer) => trozos.push(trozo));
    req.on('end', () => {
      siguientes += 1;
      res.writeHead(201, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        n: siguientes,
        method: req.method,
        cookie: req.headers.cookie ?? null,
        authorization: req.headers.authorization ?? null,
        connection: req.headers.connection ?? null,
        body: Buffer.concat(trozos).toString('utf8'),
      }));
    });
  });
  server.keepAliveTimeout = keepAliveTimeout;
  server.headersTimeout = keepAliveTimeout + 1_000;
  server.on('connection', () => conexiones.push(1));
  return new Promise<{ server: http.Server; url: string; conexiones: number[] }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('sin puerto');
      resolve({ server, url: `http://127.0.0.1:${address.port}/api/jugadores/49/objeciones`, conexiones });
    });
  });
}

describe('petición de un solo uso', () => {
  it('abre una conexión nueva aunque el servidor mantenga el socket', async () => {
    const { server, url, conexiones } = await escuchar(60_000);
    try {
      const primera = await peticionUnaVez(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"nivel_sugerido":"leyenda"}',
      });
      const segunda = await peticionUnaVez(url);
      assert.equal(primera.status, 201);
      assert.equal(primera.ok, true);
      assert.equal(segunda.ok, true);
      const cuerpo = await primera.json() as { connection: string; body: string };
      assert.equal(cuerpo.connection, 'close');
      assert.equal(cuerpo.body, '{"nivel_sugerido":"leyenda"}');
      assert.equal(conexiones.length, 2, 'cada llamada usa su propio socket');
    } finally {
      server.close();
    }
  });

  it('sigue respondiendo cuando el servidor ya cerró el keep-alive', async () => {
    const { server, url, conexiones } = await escuchar(50);
    try {
      assert.equal((await peticionUnaVez(url)).status, 201);
      await new Promise((resolve) => setTimeout(resolve, 120));
      assert.equal((await peticionUnaVez(url)).status, 201);
      assert.equal(conexiones.length, 2);
    } finally {
      server.close();
    }
  });

  it('no se queda colgada si el servidor no contesta', async () => {
    const server = http.createServer(() => {});
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('sin puerto');
    try {
      await assert.rejects(
        () => peticionUnaVez(`http://127.0.0.1:${address.port}/api/jugadores`, { timeoutMs: 200 }),
        /no respondió en 200 ms/,
      );
    } finally {
      server.close();
    }
  });

  it('manda la cookie y el basic solo al origen de QA', () => {
    process.env.QA_BASIC_AUTH_USER = 'qa-user';
    process.env.QA_BASIC_AUTH_PASSWORD = 'qa-pass';
    process.env.VERCEL_AUTOMATION_BYPASS_SECRET = 'bypass-de-prueba';
    const local = cabecerasDeApp(new URL('http://localhost:6300/api/jugadores'), [
      { name: 'sb-localhost-auth-token', value: 'base64-sesion' },
    ], true);
    assert.equal(local.cookie, 'sb-localhost-auth-token=base64-sesion');
    assert.equal(local.authorization, undefined);
    assert.equal(local['content-type'], 'application/json');
    assert.equal(local['x-vercel-protection-bypass'], 'bypass-de-prueba');

    const qa = cabecerasDeApp(new URL(`${ORIGEN_QA}/api/jugadores`), [], false);
    assert.equal(qa.cookie, undefined);
    assert.equal(qa.authorization, `Basic ${Buffer.from('qa-user:qa-pass').toString('base64')}`);
    assert.equal(qa['content-type'], undefined);
  });
});

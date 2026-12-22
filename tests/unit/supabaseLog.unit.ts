import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { parseCuerpoAlineaciones } from '../../src/lib/cuerpoAlineaciones.ts';
import {
  connectionLogLine,
  escrituraSinFilas,
  filasEscritas,
  isSupabaseConnectionError,
  logSupabaseCeroFilas,
  logSupabaseQueryError,
  queryErrorLogLine,
  rememberSupabaseServerTarget,
  requireEnv,
  resetSupabaseLogForTests,
  resolveSupabaseServerUrl,
  supabaseOrigin,
  supabaseServerFetch,
  SupabaseQueryError,
  temporadaActualIdFromResult,
} from '../../src/lib/supabaseLog.ts';

const SECRETO = 'clave-que-no-debe-salir';

afterEach(() => {
  resetSupabaseLogForTests();
});

describe('origen de Supabase', () => {
  it('se queda con protocolo, host y puerto', () => {
    assert.equal(
      supabaseOrigin(`http://user:${SECRETO}@localhost:54421/rest/v1/temporadas?apikey=${SECRETO}`),
      'http://localhost:54421',
    );
    assert.equal(supabaseOrigin('https://abc.supabase.co/rest/v1'), 'https://abc.supabase.co');
  });

  it('elige la variable y falla nombrándola, sin repetir el valor', () => {
    assert.deepEqual(
      resolveSupabaseServerUrl({
        SUPABASE_INTERNAL_URL: ' http://127.0.0.1:54321 ',
        NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co',
      }),
      { url: 'http://127.0.0.1:54321', source: 'SUPABASE_INTERNAL_URL' },
    );
    assert.throws(
      () => resolveSupabaseServerUrl({}),
      (error: unknown) => error instanceof Error && error.message.includes('NEXT_PUBLIC_SUPABASE_URL'),
    );
    assert.throws(
      () => resolveSupabaseServerUrl({ SUPABASE_INTERNAL_URL: SECRETO }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /SUPABASE_INTERNAL_URL/);
        assert.equal(error.message.includes(SECRETO), false);
        return true;
      },
    );
    assert.throws(
      () => requireEnv('  ', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'),
      (error: unknown) => error instanceof Error && error.message.includes('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
    );
  });

  it('registra el origen una sola vez', () => {
    const lineas: string[] = [];
    const original = console.info;
    console.info = (linea?: unknown) => {
      lineas.push(String(linea));
    };
    try {
      rememberSupabaseServerTarget('http://127.0.0.1:54421/rest/v1', 'NEXT_PUBLIC_SUPABASE_URL');
      rememberSupabaseServerTarget('http://127.0.0.1:54421/rest/v1', 'NEXT_PUBLIC_SUPABASE_URL');
      assert.deepEqual(lineas, [
        '[supabase] Cliente de servidor: http://127.0.0.1:54421 (NEXT_PUBLIC_SUPABASE_URL)',
      ]);
      assert.equal(lineas.some((linea) => linea.includes(SECRETO)), false);
    } finally {
      console.info = original;
    }
  });
});

describe('fallo de conexión', () => {
  it('el log nombra el origen y el código, no la ruta ni la clave', async () => {
    const causa = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:54421'), {
      code: 'ECONNREFUSED',
      address: '127.0.0.1',
      port: 54421,
    });
    const fetchError = new TypeError('fetch failed', { cause: causa });
    const originalFetch = globalThis.fetch;
    const lineas: string[] = [];
    const originalError = console.error;
    console.error = (linea?: unknown) => {
      lineas.push(String(linea));
    };
    globalThis.fetch = async () => {
      throw fetchError;
    };
    try {
      await assert.rejects(
        supabaseServerFetch(`http://user:${SECRETO}@localhost:54421/rest/v1/temporadas?apikey=${SECRETO}`),
      );
      assert.deepEqual(lineas, [
        '[supabase] No se puede conectar a la base de datos: http://localhost:54421 (ECONNREFUSED)',
      ]);
      assert.equal(lineas[0].includes(SECRETO), false);
      assert.equal(lineas[0].includes('/rest/'), false);

      const devueltoPorPostgrest = {
        message: 'TypeError: fetch failed',
        code: '',
        details: 'TypeError: fetch failed\n    at fetch',
        hint: '',
        apikey: SECRETO,
      };
      assert.equal(isSupabaseConnectionError(devueltoPorPostgrest), true);
      assert.equal(
        connectionLogLine(devueltoPorPostgrest),
        '[supabase] No se puede conectar a la base de datos: http://localhost:54421 (ECONNREFUSED)',
      );
      assert.equal(connectionLogLine(devueltoPorPostgrest).includes('at fetch'), false);
    } finally {
      globalThis.fetch = originalFetch;
      console.error = originalError;
    }
  });

  it('reconoce ENOTFOUND y un timeout', () => {
    const enotfound = new Error('getaddrinfo ENOTFOUND', { cause: { code: 'ENOTFOUND', hostname: 'db.example' } });
    assert.equal(
      connectionLogLine(enotfound, 'https://db.example:443/auth/v1'),
      '[supabase] No se puede conectar a la base de datos: https://db.example (ENOTFOUND)',
    );
    const timeout = new Error('The operation was aborted due to timeout');
    timeout.name = 'TimeoutError';
    assert.equal(
      connectionLogLine(timeout, 'http://127.0.0.1:54421'),
      '[supabase] No se puede conectar a la base de datos: http://127.0.0.1:54421 (ETIMEDOUT)',
    );
  });
});

describe('otros errores de consulta', () => {
  it('registra operación, message, code, details y hint, y nada más', () => {
    const error = {
      message: 'duplicate key value violates unique constraint',
      code: '23505',
      details: 'Key (fecha) already exists',
      hint: 'Revisa la fecha',
      apikey: SECRETO,
      headers: { Authorization: `Bearer ${SECRETO}` },
    };
    const linea = queryErrorLogLine('alineaciones insert', error);
    assert.equal(
      linea,
      '[supabase] alineaciones insert: message=duplicate key value violates unique constraint code=23505 details=Key (fecha) already exists hint=Revisa la fecha',
    );
    assert.equal(linea.includes(SECRETO), false);
    assert.equal(isSupabaseConnectionError(error), false);
  });
});

describe('escritura con 0 filas', () => {
  it('una lista vacía no es un guardado y el log cita partido, jugadores y RLS', () => {
    assert.equal(filasEscritas([]), 0);
    assert.equal(filasEscritas([{ id: 9 }]), 1);
    assert.equal(filasEscritas([{ id: 1 }, { id: 2 }]), 2);
    assert.equal(filasEscritas(null), 0);
    assert.equal(escrituraSinFilas([], null), true);
    assert.equal(escrituraSinFilas([{ id: 9 }], null), false);
    assert.equal(escrituraSinFilas([], { message: 'fetch failed' }), false);

    const lineas: string[] = [];
    const originalError = console.error;
    console.error = (linea?: unknown) => {
      lineas.push(String(linea));
    };
    try {
      logSupabaseCeroFilas(
        'alineaciones update',
        'no se actualizó el partido 12 para los jugadores 3, 8',
      );
      assert.equal(
        lineas[0],
        '[supabase] alineaciones update: no se actualizó el partido 12 para los jugadores 3, 8. Causa probable: RLS o la fila no existe.',
      );
      assert.equal(lineas[0].includes(SECRETO), false);
    } finally {
      console.error = originalError;
    }
  });

  it('el body de armar equipos exige equipo1 y equipo2 con id y jugadores', () => {
    assert.equal(parseCuerpoAlineaciones(null), null);
    assert.equal(parseCuerpoAlineaciones({ equipo1: { id: 1 } }), null);
    assert.equal(parseCuerpoAlineaciones({ equipo1: { id: 1, jugadores: [{}] }, equipo2: { id: 2, jugadores: [] } }), null);
    assert.deepEqual(
      parseCuerpoAlineaciones({
        equipo1: { id: 1, jugadores: [{ id: 3, nombre: 'Ana' }] },
        equipo2: { id: 2, jugadores: [] },
      }),
      { equipo1: { id: 1, jugadores: [{ id: 3 }] }, equipo2: { id: 2, jugadores: [] } },
    );
  });
});

describe('getTemporadaActualId', () => {
  it('comprueba error antes de leer data', () => {
    const error = { message: 'TypeError: fetch failed', code: '', details: '', hint: '' };
    assert.throws(
      () => temporadaActualIdFromResult(null, error),
      (thrown: unknown) => {
        assert.ok(thrown instanceof SupabaseQueryError);
        assert.equal(thrown.connection, true);
        assert.equal(thrown.message.includes('http://'), false);
        assert.equal(thrown.cause, error);
        return true;
      },
    );
    assert.equal(temporadaActualIdFromResult(null, null), null);
    assert.equal(temporadaActualIdFromResult([], null), null);
    assert.equal(temporadaActualIdFromResult([{ id: 4 }], null), 4);
  });

  it('un error de consulta que no es de red no es un TypeError por data null', () => {
    const error = { message: 'permission denied', code: '42501', details: '', hint: '' };
    const lineas: string[] = [];
    const originalError = console.error;
    console.error = (linea?: unknown) => {
      lineas.push(String(linea));
    };
    try {
      assert.throws(
        () => temporadaActualIdFromResult(null, error),
        (thrown: unknown) => thrown instanceof SupabaseQueryError && thrown.connection === false,
      );
      logSupabaseQueryError('temporadas select id', error);
      assert.equal(lineas[0].startsWith('[supabase] temporadas select id:'), true);
      assert.equal(lineas[0].includes('code=42501'), true);
    } finally {
      console.error = originalError;
    }
  });
});

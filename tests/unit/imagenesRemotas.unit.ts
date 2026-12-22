import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { patronAlmacenSupabase } from '../../src/lib/imagenesRemotas.ts';

describe('patrones de imagen de Storage', () => {
  it('sale del host de NEXT_PUBLIC_SUPABASE_URL', () => {
    assert.deepEqual(patronAlmacenSupabase('http://localhost:54421'), [{
      protocol: 'http',
      hostname: 'localhost',
      port: '54421',
      pathname: '/storage/v1/object/public/**',
    }]);
    assert.deepEqual(patronAlmacenSupabase('https://supabase.example/'), [{
      protocol: 'https',
      hostname: 'supabase.example',
      pathname: '/storage/v1/object/public/**',
    }]);
    assert.deepEqual(patronAlmacenSupabase(undefined), []);
    assert.deepEqual(patronAlmacenSupabase('no es una url'), []);
  });
});

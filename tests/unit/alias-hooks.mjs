import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const src = fileURLToPath(new URL('../../src/', import.meta.url));

function puedeProbarJs(specifier) {
  return !specifier.startsWith('.')
    && !specifier.startsWith('/')
    && !specifier.startsWith('node:')
    && !specifier.startsWith('@/')
    && !specifier.endsWith('.js')
    && !specifier.endsWith('.json');
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const base = new URL(specifier.slice(2), pathToFileURL(`${src}/`));
    const ts = new URL(`${base.href}.ts`);
    const tsx = new URL(`${base.href}.tsx`);
    const elegido = existsSync(fileURLToPath(ts)) ? ts : tsx;
    return nextResolve(elegido.href, context);
  }
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    // dayjs no declara "exports": Node, al cargar el .ts como ESM, exige
    // la extensión que el bundler de Next sí resuelve solo.
    if (puedeProbarJs(specifier) && error?.code === 'ERR_MODULE_NOT_FOUND') {
      return nextResolve(`${specifier}.js`, context);
    }
    throw error;
  }
}

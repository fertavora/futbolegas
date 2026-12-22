/**
 * Diagnóstico de Supabase en el servidor. Solo se registra el origen
 * (protocolo, host y puerto) y campos de error ya públicos de PostgREST.
 * Nunca claves, tokens, cookies, cabeceras ni la ruta de la petición.
 *
 * @supabase/postgrest-js 1.17 copia message/stack/code del fallo de fetch
 * y tira `error.cause` (ECONNREFUSED, ENOTFOUND, timeout). El fetch de
 * servidor guarda esa causa un instante para que el log sí la vea.
 */

export type SupabaseUrlSource = 'SUPABASE_INTERNAL_URL' | 'NEXT_PUBLIC_SUPABASE_URL';

const CODIGOS_DE_RED = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ECONNABORTED',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

const VENTANA_FALLO_RED_MS = 2000;
const VENTANA_LINEA_REPETIDA_MS = 500;

export class SupabaseQueryError extends Error {
  readonly connection: boolean;

  constructor(message: string, connection: boolean, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'SupabaseQueryError';
    this.connection = connection;
  }
}

type CausaRed = { code: string };
type FalloRed = { causa: CausaRed; origen: string; at: number };

let objetivoRegistrado = false;
let origenActual: string | null = null;
let ultimoFalloRed: FalloRed | null = null;
let ultimaLinea = '';
let ultimaLineaEn = 0;

export function resetSupabaseLogForTests(): void {
  objetivoRegistrado = false;
  origenActual = null;
  ultimoFalloRed = null;
  ultimaLinea = '';
  ultimaLineaEn = 0;
}

export function supabaseOrigin(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('La URL de Supabase debe usar http o https');
  }
  return parsed.origin;
}

function urlValida(url: string, variable: SupabaseUrlSource): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`La variable ${variable} no contiene una URL válida`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`La variable ${variable} debe usar http o https`);
  }
}

export function resolveSupabaseServerUrl(env: NodeJS.ProcessEnv): { url: string; source: SupabaseUrlSource } {
  const internal = env.SUPABASE_INTERNAL_URL?.trim();
  if (internal) {
    urlValida(internal, 'SUPABASE_INTERNAL_URL');
    return { url: internal, source: 'SUPABASE_INTERNAL_URL' };
  }
  const publica = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!publica) {
    throw new Error('Falta la variable de entorno NEXT_PUBLIC_SUPABASE_URL');
  }
  urlValida(publica, 'NEXT_PUBLIC_SUPABASE_URL');
  return { url: publica, source: 'NEXT_PUBLIC_SUPABASE_URL' };
}

export function requireEnv(value: string | undefined, name: string): string {
  const limpio = value?.trim();
  if (!limpio) {
    throw new Error(`Falta la variable de entorno ${name}`);
  }
  return limpio;
}

export function rememberSupabaseServerTarget(url: string, source: SupabaseUrlSource): void {
  const origen = supabaseOrigin(url);
  origenActual = origen;
  if (objetivoRegistrado) return;
  objetivoRegistrado = true;
  console.info(`[supabase] Cliente de servidor: ${origen} (${source})`);
}

function texto(value: unknown, max = 200): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').slice(0, max);
}

function campo(error: unknown, key: string): string {
  if (!error || typeof error !== 'object' || !(key in error)) return '';
  return texto((error as Record<string, unknown>)[key]);
}

function leerCausaRed(error: unknown, depth = 0): CausaRed | null {
  if (!error || typeof error !== 'object' || depth > 6) return null;
  const actual = error as Record<string, unknown>;
  const code = typeof actual.code === 'string' ? actual.code : '';
  if (CODIGOS_DE_RED.has(code)) return { code };

  if (Array.isArray(actual.errors)) {
    for (const anidado of actual.errors) {
      const encontrada = leerCausaRed(anidado, depth + 1);
      if (encontrada) return encontrada;
    }
  }
  if ('cause' in actual) return leerCausaRed(actual.cause, depth + 1);
  return null;
}

function esTimeout(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const actual = error as { name?: string; message?: string; cause?: unknown };
  if (actual.name === 'TimeoutError') return true;
  if (typeof actual.message === 'string' && /timeout|timed out/i.test(actual.message)) return true;
  if (actual.cause && actual.cause !== error) return esTimeout(actual.cause);
  return false;
}

function falloReciente(): FalloRed | null {
  if (!ultimoFalloRed) return null;
  if (Date.now() - ultimoFalloRed.at > VENTANA_FALLO_RED_MS) return null;
  return ultimoFalloRed;
}

function mensajeDe(error: unknown): string {
  if (error instanceof Error) return error.message;
  return campo(error, 'message');
}

export function isSupabaseConnectionError(error: unknown): boolean {
  if (error instanceof SupabaseQueryError) return error.connection;
  if (leerCausaRed(error) || esTimeout(error)) return true;
  const mensaje = mensajeDe(error);
  if (/fetch failed|failed to fetch/i.test(mensaje)) return true;
  const code = campo(error, 'code');
  if (CODIGOS_DE_RED.has(code)) return true;
  return Boolean(falloReciente() && /fetch failed|failed to fetch/i.test(mensaje));
}

function codigoDeConexion(error: unknown): string {
  return leerCausaRed(error)?.code
    ?? (esTimeout(error) ? 'ETIMEDOUT' : undefined)
    ?? falloReciente()?.causa.code
    ?? 'FETCH_FAILED';
}

function origenDeConexion(requestUrl?: string): string {
  if (requestUrl) {
    try {
      return supabaseOrigin(requestUrl);
    } catch {
      // La petición no trae una URL http(s). Se usa el origen ya registrado.
    }
  }
  return falloReciente()?.origen ?? origenActual ?? 'desconocido';
}

export function connectionLogLine(error: unknown, requestUrl?: string): string {
  return `[supabase] No se puede conectar a la base de datos: ${origenDeConexion(requestUrl)} (${codigoDeConexion(error)})`;
}

export function queryErrorLogLine(operation: string, error: unknown): string {
  return [
    `[supabase] ${operation}:`,
    `message=${mensajeDe(error) || campo(error, 'message')}`,
    `code=${campo(error, 'code')}`,
    `details=${campo(error, 'details')}`,
    `hint=${campo(error, 'hint')}`,
  ].join(' ');
}

function emitir(linea: string): void {
  const ahora = Date.now();
  if (linea === ultimaLinea && ahora - ultimaLineaEn < VENTANA_LINEA_REPETIDA_MS) return;
  ultimaLinea = linea;
  ultimaLineaEn = ahora;
  console.error(linea);
}

export function logSupabaseQueryError(operation: string, error: unknown): void {
  if (isSupabaseConnectionError(error)) {
    emitir(connectionLogLine(error));
    return;
  }
  emitir(queryErrorLogLine(operation, error));
}

function urlDeLaPeticion(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function recordarFalloDeRed(error: unknown, requestUrl: string): void {
  const causa = leerCausaRed(error) ?? (esTimeout(error) ? { code: 'ETIMEDOUT' } : null);
  if (!causa && !/fetch failed|failed to fetch/i.test(mensajeDe(error))) return;
  let origen = origenActual ?? '';
  try {
    origen = supabaseOrigin(requestUrl);
  } catch {
    // Sin origen parseable no se guarda la ruta ni la query.
  }
  ultimoFalloRed = { causa: causa ?? { code: 'FETCH_FAILED' }, origen, at: Date.now() };
}

export const supabaseServerFetch: typeof fetch = async (input, init) => {
  const requestUrl = urlDeLaPeticion(input);
  try {
    return await fetch(input, init);
  } catch (error) {
    recordarFalloDeRed(error, requestUrl);
    logSupabaseQueryError('fetch', error);
    throw error;
  }
};

/** Filas que devolvió un UPDATE/DELETE con `.select()`. Sin filas, `0`. */
export function filasEscritas(data: unknown): number {
  return Array.isArray(data) ? data.length : 0;
}

/** True cuando la escritura no falló con `error` y tampoco tocó ninguna fila. */
export function escrituraSinFilas(data: unknown, error: unknown): boolean {
  return !error && filasEscritas(data) === 0;
}

export function logSupabaseCeroFilas(operacion: string, detalle: string): void {
  const texto = detalle.replace(/\s+/g, ' ').slice(0, 500);
  console.error(`[supabase] ${operacion}: ${texto}. Causa probable: RLS o la fila no existe.`);
}

export function temporadaActualIdFromResult(
  data: { id: number }[] | null | undefined,
  error: unknown,
): number | null {
  if (error) {
    const connection = isSupabaseConnectionError(error);
    logSupabaseQueryError('temporadas select id', error);
    const message = connection
      ? 'No se puede conectar a la base de datos'
      : 'No se pudo consultar la temporada actual';
    throw new SupabaseQueryError(message, connection, error);
  }
  const fila = data?.[0];
  return fila ? fila.id : null;
}

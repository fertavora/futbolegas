import http from 'node:http';
import https from 'node:https';

/**
 * Cliente HTTP de un solo uso para los tests.
 *
 * `page.request` de Playwright 1.54 comparte un agente global con
 * `keepAlive: true` (`httpHappyEyeballsAgent`). El servidor de Node cierra
 * ese socket a los 5 s (`keepAliveTimeout`). La siguiente petición, si el
 * agente aún lo tiene en el pool, recibe `read ECONNRESET` o se queda
 * leyendo para siempre: aquí el timeout de acción es 0, así que esa lectura
 * consume el timeout del test. `maxRetries` solo reintenta ECONNRESET y
 * vale 0. `agent: false` abre y cierra una conexión en cada llamada.
 */
export const ORIGEN_QA = 'https://qa.example.com';
export const TIMEOUT_PETICION_MS = 45_000;

export type RespuestaHttp = {
  status: number;
  ok: boolean;
  text: () => Promise<string>;
  // Igual que APIResponse.json(): el test lee el cuerpo sin castear.
  json: () => Promise<any>;
};

export function urlDeApp(path: string): URL {
  const base = process.env.BASE_URL || 'http://localhost:6300';
  return new URL(path, base.endsWith('/') ? base : `${base}/`);
}

export function cabecerasDeApp(
  url: URL,
  cookies: Array<{ name: string; value: string }>,
  conCuerpo: boolean,
): Record<string, string> {
  const headers: Record<string, string> = {
    accept: 'application/json',
    'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET || '',
    'x-vercel-set-bypass-cookie': 'true',
  };
  if (cookies.length > 0) {
    headers.cookie = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
  }
  if (url.origin === ORIGEN_QA) {
    const user = process.env.QA_BASIC_AUTH_USER;
    const password = process.env.QA_BASIC_AUTH_PASSWORD;
    if (user && password) {
      headers.authorization = `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
    }
  }
  if (conCuerpo) headers['content-type'] = 'application/json';
  return headers;
}

type InitPeticion = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
};

export function peticionUnaVez(url: string | URL, init: InitPeticion = {}): Promise<RespuestaHttp> {
  const destino = typeof url === 'string' ? new URL(url) : url;
  const method = (init.method || 'GET').toUpperCase();
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  headers.connection = 'close';
  if (init.body != null && headers['content-length'] == null && headers['Content-Length'] == null) {
    headers['content-length'] = String(Buffer.byteLength(init.body));
  }
  const timeoutMs = init.timeoutMs ?? TIMEOUT_PETICION_MS;
  const lib = destino.protocol === 'https:' ? https : http;

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const code = error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: string }).code || '')
        : '';
      const message = error instanceof Error ? error.message : String(error);
      reject(new Error(
        `No hubo respuesta de ${destino.origin}${destino.pathname}${code ? ` (${code})` : ''}: ${message}`,
      ));
    };

    const req = lib.request(
      destino,
      { method, headers, agent: false },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('error', finish);
        res.on('end', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const status = res.statusCode ?? 0;
          const body = Buffer.concat(chunks).toString('utf8');
          resolve({
            status,
            ok: status >= 200 && status < 300,
            text: async () => body,
            json: async () => JSON.parse(body),
          });
        });
      },
    );

    const timer = setTimeout(() => {
      req.destroy(new Error(`no respondió en ${timeoutMs} ms`));
    }, timeoutMs);
    req.on('error', finish);
    if (init.body != null) req.write(init.body);
    req.end();
  });
}

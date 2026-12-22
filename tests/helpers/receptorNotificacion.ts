import { createServer, type IncomingMessage } from 'node:http';

export type PeticionCapturada = {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  body: string;
};

export function esReceptorLocal(webhookUrl: string): boolean {
  try {
    const destino = new URL(webhookUrl);
    return destino.hostname === '127.0.0.1' || destino.hostname === 'localhost' || destino.hostname === '::1';
  } catch {
    return false;
  }
}

export async function abrirReceptor(webhookUrl: string): Promise<{
  peticiones: PeticionCapturada[];
  cerrar: () => Promise<void>;
}> {
  const destino = new URL(webhookUrl);
  const port = Number(destino.port);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error('El receptor de prueba necesita un puerto explícito');
  }

  const peticiones: PeticionCapturada[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    req.on('end', () => {
      peticiones.push({
        method: req.method ?? '',
        path: req.url ?? '',
        headers: req.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      res.writeHead(204);
      res.end();
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });

  return {
    peticiones,
    cerrar: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections?.();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

export async function esperarPeticion(
  peticiones: PeticionCapturada[],
  coincide: (peticion: PeticionCapturada) => boolean,
  timeoutMs: number,
): Promise<PeticionCapturada> {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    const encontrada = peticiones.find(coincide);
    if (encontrada) return encontrada;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('No llegó la notificación al receptor local');
}

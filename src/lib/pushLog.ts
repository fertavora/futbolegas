const PREFIJO = '[push]';

export function endpointCorto(endpoint: string): string {
  try {
    const url = new URL(endpoint);
    const cola = url.pathname.replace(/\/+$/, '').slice(-4);
    return cola ? `${url.host}/…${cola}` : url.host;
  } catch {
    return 'endpoint-invalido';
  }
}

export function pushInfo(mensaje: string): void {
  console.info(`${PREFIJO} ${mensaje}`);
}

export function pushError(mensaje: string): void {
  console.error(`${PREFIJO} ${mensaje}`);
}

export function detalleSeguro(error: unknown): string {
  if (!error || typeof error !== 'object') return 'Error';
  const nombre = error instanceof Error ? error.name : 'Error';
  const codigo = 'code' in error && typeof error.code === 'string' ? error.code : '';
  const status = 'statusCode' in error && typeof error.statusCode === 'number'
    ? String(error.statusCode)
    : '';
  const crudo = error instanceof Error ? error.message : '';
  const message = crudo
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[jwt]')
    .replace(/https?:\/\/\S+/g, '[url]')
    .slice(0, 160);
  return [nombre, codigo && `code=${codigo}`, status && `status=${status}`, message]
    .filter(Boolean)
    .join(' ');
}

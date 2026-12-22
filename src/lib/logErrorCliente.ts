export type DetalleFalloCliente = {
  mensaje: string;
  stack: string;
  url: string;
  status: number | null;
  cuerpo: unknown;
  motivo: string | null;
};

export function detalleFalloCliente(input: {
  error?: unknown;
  motivo?: string | null;
  url?: string;
  status?: number | null;
  cuerpo?: unknown;
}): DetalleFalloCliente {
  const error = input.error;
  const mensaje = error instanceof Error
    ? error.message
    : (input.motivo ?? (error == null ? 'error desconocido' : String(error)));
  return {
    mensaje,
    stack: error instanceof Error ? (error.stack ?? '') : '',
    url: input.url ?? '',
    status: input.status ?? null,
    cuerpo: input.cuerpo ?? null,
    motivo: input.motivo ?? null,
  };
}

export function debeEnviarFalloAlServidor(nodeEnv: string | undefined): boolean {
  return nodeEnv !== 'production';
}

export function registrarFalloCliente(input: {
  error?: unknown;
  motivo?: string | null;
  url?: string;
  status?: number | null;
  cuerpo?: unknown;
}): void {
  const detalle = detalleFalloCliente(input);
  console.error('[propuesta]', detalle.mensaje, detalle.stack, detalle);
  if (!debeEnviarFalloAlServidor(process.env.NODE_ENV)) return;
  void fetch('/api/dev/log-error', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(detalle),
  }).catch(() => undefined);
}

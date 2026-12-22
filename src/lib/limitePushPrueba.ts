const VENTANA_MS = 30_000;
const ultimos = new Map<string, number>();

export function reiniciarLimitePushPrueba(): void {
  ultimos.clear();
}

export function puedeEnviarPrueba(userId: string, ahora = Date.now()): { ok: true } | { ok: false; esperaMs: number } {
  const previo = ultimos.get(userId);
  if (previo !== undefined && ahora - previo < VENTANA_MS) {
    return { ok: false, esperaMs: VENTANA_MS - (ahora - previo) };
  }
  return { ok: true };
}

export function marcarEnvioPrueba(userId: string, ahora = Date.now()): void {
  ultimos.set(userId, ahora);
}

export function rechazoDePrueba(
  permiso: { ok: true } | { ok: false; esperaMs: number },
): { status: 429; error: string; segundos: number } | null {
  if (permiso.ok) return null;
  const segundos = Math.max(1, Math.ceil(permiso.esperaMs / 1000));
  return {
    status: 429,
    segundos,
    error: `Espera ${segundos} s antes de enviar otra prueba`,
  };
}

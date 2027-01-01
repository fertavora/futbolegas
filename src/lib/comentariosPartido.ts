export const EMOJIS_REACCION = ['⚽', '🔥', '😂', '👏'] as const;
export type EmojiReaccion = (typeof EMOJIS_REACCION)[number];

export const MAX_TEXTO_COMENTARIO = 500;
export const UMBRAL_CONTADOR_COMENTARIO = 400;
export const LIMITE_COMENTARIOS_POR_MINUTO = 5;
export const VENTANA_AVISO_COMENTARIOS_MS = 30 * 60 * 1000;

export function esEmojiReaccion(valor: unknown): valor is EmojiReaccion {
  return typeof valor === 'string' && (EMOJIS_REACCION as readonly string[]).includes(valor);
}

export function textoComentarioValido(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const texto = valor.trim();
  if (texto.length < 1 || texto.length > MAX_TEXTO_COMENTARIO) return null;
  return texto;
}

export function mostrarContadorComentario(longitud: number): boolean {
  return Number.isInteger(longitud) && longitud >= UMBRAL_CONTADOR_COMENTARIO;
}

export function tiempoRelativoComentario(iso: string, ahora = new Date()): string {
  const instante = Date.parse(iso);
  if (!Number.isFinite(instante)) return '';
  const delta = Math.max(0, ahora.getTime() - instante);
  const minutos = Math.floor(delta / 60000);
  if (minutos < 1) return 'ahora';
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;
  const dias = Math.floor(horas / 24);
  if (dias < 7) return `hace ${dias} d`;
  return `hace ${Math.floor(dias / 7)} sem`;
}

export function textoLineaInicio(comentarios: number, reacciones: number): string {
  const n = Number.isInteger(comentarios) && comentarios > 0 ? comentarios : 0;
  const m = Number.isInteger(reacciones) && reacciones > 0 ? reacciones : 0;
  return `💬 ${n} · 🔥 ${m}`;
}

export type ResumenReaccion = {
  emoji: EmojiReaccion;
  total: number;
  mia: boolean;
};

export function resumenReacciones(
  filas: readonly { emoji?: unknown; user_id?: unknown }[],
  userId: string | null,
): ResumenReaccion[] {
  return EMOJIS_REACCION.map((emoji) => {
    const delEmoji = filas.filter((fila) => fila.emoji === emoji);
    return {
      emoji,
      total: delEmoji.length,
      mia: Boolean(userId) && delEmoji.some((fila) => fila.user_id === userId),
    };
  });
}

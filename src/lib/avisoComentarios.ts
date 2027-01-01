import { textoRelojLiga } from '@/lib/notificaciones';
import type { MensajePush } from '@/lib/pushMensajes';
import { VENTANA_AVISO_COMENTARIOS_MS } from '@/lib/comentariosPartido';

export function textoAvisoComentarios(cantidad: number, fecha: string): string | null {
  if (!Number.isInteger(cantidad) || cantidad < 1) return null;
  const reloj = textoRelojLiga(fecha);
  if (!reloj) return null;
  if (cantidad === 1) return `1 comentario nuevo en el partido del ${reloj.dia} ⚽`;
  return `${cantidad} comentarios nuevos en el partido del ${reloj.dia} ⚽`;
}

export function mensajeAvisoComentarios(
  cantidad: number,
  fecha: string,
  partidoId: number,
): MensajePush | null {
  const body = textoAvisoComentarios(cantidad, fecha);
  if (!body || !Number.isInteger(partidoId)) return null;
  return {
    title: 'Comentarios del partido',
    body,
    url: `/partidoDetalle/${partidoId}`,
  };
}

export function debeEnviarAvisoComentarios(
  ultimoAvisoAt: string | null | undefined,
  ahora: Date,
  ventanaMs = VENTANA_AVISO_COMENTARIOS_MS,
): boolean {
  if (!ultimoAvisoAt) return true;
  const previo = Date.parse(ultimoAvisoAt);
  if (!Number.isFinite(previo)) return true;
  return ahora.getTime() - previo >= ventanaMs;
}

export function destinatarioAvisoComentarios(opciones: {
  userId: string;
  autorId: string;
  avisoActivo: boolean;
  jugoElPartido: boolean;
}): boolean {
  if (!opciones.jugoElPartido) return false;
  if (!opciones.avisoActivo) return false;
  if (!opciones.userId || opciones.userId === opciones.autorId) return false;
  return true;
}

export function cantidadPendienteAviso(
  comentarios: readonly { userId: string; createdAt: string }[],
  destinatarioId: string,
  ultimoAvisoAt: string | null,
): number {
  const corte = ultimoAvisoAt ? Date.parse(ultimoAvisoAt) : Number.NEGATIVE_INFINITY;
  return comentarios.filter((comentario) => {
    if (comentario.userId === destinatarioId) return false;
    const creado = Date.parse(comentario.createdAt);
    return Number.isFinite(creado) && creado > corte;
  }).length;
}

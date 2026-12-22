export const BUCKET_AVATARES = 'avatares';
export const PREFIJO_AVATAR_STORAGE = 'avatares/';

/** Original que el navegador acepta antes de recortar. */
export const TAMANO_ORIGINAL_MAX_BYTES = 10 * 1024 * 1024;
/** Tope del bucket y de la subida ya procesada. 2 MiB. */
export const TAMANO_SUBIDA_MAX_BYTES = 2 * 1024 * 1024;

export const LADO_AVATAR_PX = 512;
export const CALIDAD_AVATAR = 0.85;

export const MENSAJE_ORIGINAL_GRANDE = 'La imagen es demasiado grande (máx. 10 MB)';
export const MENSAJE_SUBIDA_GRANDE = 'La imagen es demasiado grande (máx. 2 MB)';
export const MENSAJE_FORMATO = 'Formato no compatible';
export const MENSAJE_SUBIDA = 'No se pudo subir la foto. Inténtalo de nuevo.';
export const MENSAJE_QUITAR = 'No se pudo quitar la foto. Inténtalo de nuevo.';

const MIME_SUBIDA = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
} as const;

export type MimeAvatar = keyof typeof MIME_SUBIDA;
export type ExtensionAvatar = (typeof MIME_SUBIDA)[MimeAvatar];

function mimeLimpio(type: string): string {
  return type.split(';')[0]?.trim().toLowerCase() ?? '';
}

export function validarOriginalAvatar(input: { type: string; size: number }): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(input.size) || input.size <= 0) {
    return { ok: false, error: MENSAJE_FORMATO };
  }
  if (input.size > TAMANO_ORIGINAL_MAX_BYTES) {
    return { ok: false, error: MENSAJE_ORIGINAL_GRANDE };
  }
  const mime = mimeLimpio(input.type);
  if (mime && !mime.startsWith('image/')) {
    return { ok: false, error: MENSAJE_FORMATO };
  }
  return { ok: true };
}

export function validarSubidaAvatar(input: {
  type: string;
  size: number;
}): { ok: true; mime: MimeAvatar; extension: ExtensionAvatar } | { ok: false; error: string } {
  if (!Number.isFinite(input.size) || input.size <= 0) {
    return { ok: false, error: MENSAJE_FORMATO };
  }
  if (input.size > TAMANO_SUBIDA_MAX_BYTES) {
    return { ok: false, error: MENSAJE_SUBIDA_GRANDE };
  }
  const mime = mimeLimpio(input.type);
  if (mime !== 'image/webp' && mime !== 'image/jpeg') {
    return { ok: false, error: MENSAJE_FORMATO };
  }
  return { ok: true, mime, extension: MIME_SUBIDA[mime] };
}

export function rutaObjetoAvatar(jugadorId: number, marca: number, extension: ExtensionAvatar): { objeto: string; columna: string } {
  const objeto = `${jugadorId}/${marca}.${extension}`;
  return { objeto, columna: `${PREFIJO_AVATAR_STORAGE}${objeto}` };
}

/** Ruta dentro del bucket si el valor guardado es la foto de este jugador. Si no, null. */
export function objetoAvatarPropio(avatarImage: string | null | undefined, jugadorId: number): string | null {
  const valor = avatarImage?.trim() ?? '';
  const prefijo = `${PREFIJO_AVATAR_STORAGE}${jugadorId}/`;
  if (!valor.startsWith(prefijo)) return null;
  const objeto = valor.slice(PREFIJO_AVATAR_STORAGE.length);
  if (!new RegExp(`^${jugadorId}/\\d+\\.(webp|jpg)$`).test(objeto)) return null;
  return objeto;
}

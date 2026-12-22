import { PREFIJO_AVATAR_STORAGE } from '@/lib/avatarPerfil';

/** Filename stored in jugadores.avatar_image when the player has no photo. */
export const LOGO_AVATAR_FILENAME = 'futbolegas-logo.png';

function urlSupabasePublica(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
}

function rutaStorageSegura(valor: string): boolean {
  return valor.startsWith(PREFIJO_AVATAR_STORAGE)
    && !valor.includes('..')
    && !valor.includes('\\')
    && !/[\s?#]/.test(valor);
}

/**
 * Maps jugadores.avatar_image to a public URL.
 * A storage path (avatares/...) is the public object URL in every environment.
 * The default logo lives at the public root.
 * Seed photos live in /jugadores/{id}.png: portraits from randomuser.me
 * (nat=es, seed=futbolegas) downloaded into the repo so local, CI and QA
 * render the same files without calling that host.
 * A missing or logo filename never points at /jugadores/, so next/image does not
 * optimize a path that would 404 as text/html.
 */
export function jugadorAvatarSrc(avatarImage: string | null | undefined): string {
  const crudo = avatarImage?.trim() ?? '';
  if (crudo.startsWith(PREFIJO_AVATAR_STORAGE)) {
    const base = urlSupabasePublica();
    if (!base || !rutaStorageSegura(crudo)) return `/${LOGO_AVATAR_FILENAME}`;
    return `${base}/storage/v1/object/public/${crudo}`;
  }
  const filename = avatarImage?.split('/').pop()?.trim();
  if (!filename || filename === LOGO_AVATAR_FILENAME) {
    return `/${LOGO_AVATAR_FILENAME}`;
  }
  return `/jugadores/${filename}`;
}

/** Storage avatars skip the optimizer: local Supabase is http and a private host. */
export function avatarSinOptimizar(src: string): boolean {
  return src.includes('/storage/v1/object/public/avatares/');
}

/** True when avatar_image points at a player photo, not the default logo. */
export function jugadorTieneFoto(avatarImage: string | null | undefined): boolean {
  const filename = avatarImage?.split('/').pop()?.trim();
  return Boolean(filename && filename !== LOGO_AVATAR_FILENAME);
}

import { PREFIJO_AVATAR_STORAGE } from '@/lib/avatarPerfil';

/** Filename stored in jugadores.avatar_image when the player has no photo. */
export const LOGO_AVATAR_FILENAME = 'litoral-beach-logo.png';

/**
 * Real files under /jugadores only ship in the UI when this is exactly '1'.
 * next.config sets it from VERCEL_ENV === 'production' and inlines it into
 * the client bundle. Any other value (unset, '0', preview, QA, local) is off.
 * Read it inside the function so unit tests can toggle it and Next can
 * replace this exact member expression at build time.
 */
function fotosReales(): boolean {
  return process.env.NEXT_PUBLIC_FOTOS_REALES === '1';
}

/**
 * CI of the PR suite sets this so {id}.png renders the logo and the browser
 * never calls randomuser.me. Unset everywhere else. Production still wins.
 */
function avatarEnLogo(): boolean {
  return process.env.NEXT_PUBLIC_AVATAR_LOGO === '1';
}

const ARCHIVO_ID = /^(\d+)\.png$/;

/**
 * Stable placeholder for a player id. n is id mod 100 (0–99).
 * Always the men portrait. The same id always maps to the same file.
 */
export function urlRetratoDummy(id: number): string {
  const n = ((id % 100) + 100) % 100;
  return `https://randomuser.me/api/portraits/men/${n}.jpg`;
}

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
 * A storage path (avatares/...) is the public object URL in every environment,
 * before the fotosReales / randomuser / CI-logo rules.
 * The default logo lives at the public root in every environment.
 * In production {id}.png stays /jugadores/{archivo}.
 * In the PR CI suite (NEXT_PUBLIC_AVATAR_LOGO=1) it is the logo.
 * Everywhere else it is a randomuser.me portrait, so the real file is not requested.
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
  const archivo = ARCHIVO_ID.exec(filename);
  if (archivo && !fotosReales()) {
    if (avatarEnLogo()) return `/${LOGO_AVATAR_FILENAME}`;
    return urlRetratoDummy(Number(archivo[1]));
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

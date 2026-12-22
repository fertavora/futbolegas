/**
 * Nombre de la cookie de sesión. @supabase/ssr lo deriva del host de la URL
 * (`sb-<primer segmento>-auth-token`). En QA el navegador habla con el host
 * público y el servidor con SUPABASE_INTERNAL_URL; si cada uno calcula el
 * nombre por su cuenta, el servidor no lee la sesión.
 *
 * Se calcula siempre desde NEXT_PUBLIC_SUPABASE_URL, que es la misma URL en
 * navegador y servidor. En dev, CI y producción coincide con el default de
 * la librería, así que las cookies que ya existen siguen valiendo.
 */
export function getSupabaseAuthCookieOptions(): { name: string } | undefined {
  const publicUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!publicUrl) return undefined;

  let hostname: string;
  try {
    hostname = new URL(publicUrl).hostname;
  } catch {
    return undefined;
  }

  const ref = hostname.split('.')[0];
  if (!ref) return undefined;
  return { name: `sb-${ref}-auth-token` };
}

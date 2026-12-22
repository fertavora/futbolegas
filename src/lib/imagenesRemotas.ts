export type PatronImagenRemota = {
  protocol: 'http' | 'https';
  hostname: string;
  port?: string;
  pathname: string;
};

/** Host de Storage a partir de NEXT_PUBLIC_SUPABASE_URL. Sin la variable, no añade dominios. */
export function patronAlmacenSupabase(supabaseUrl: string | undefined): PatronImagenRemota[] {
  if (!supabaseUrl) return [];
  let url: URL;
  try {
    url = new URL(supabaseUrl);
  } catch {
    return [];
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return [];
  return [{
    protocol: url.protocol === 'http:' ? 'http' : 'https',
    hostname: url.hostname,
    ...(url.port ? { port: url.port } : {}),
    pathname: '/storage/v1/object/public/**',
  }];
}

const supabaseUrl = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export async function adminAccessToken(): Promise<string> {
  const response = await fetch(`${supabaseUrl()}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: anonKey(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: process.env.TEST_USER_EMAIL,
      password: process.env.TEST_USER_PASSWORD,
    }),
  });

  if (!response.ok) {
    throw new Error(`No se pudo obtener la sesión de admin (${response.status})`);
  }

  const body = await response.json();
  if (!body.access_token) {
    throw new Error('La sesión de admin no trajo access_token');
  }
  return body.access_token as string;
}

export async function adminHeaders(extra: Record<string, string> = {}) {
  const token = await adminAccessToken();
  return {
    apikey: anonKey(),
    Authorization: `Bearer ${token}`,
    ...extra,
  };
}

export async function adminRest(path: string, init: RequestInit = {}) {
  const headers = await adminHeaders(init.headers as Record<string, string> | undefined);
  return fetch(`${supabaseUrl()}${path}`, { ...init, headers });
}

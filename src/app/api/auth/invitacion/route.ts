import { NextResponse } from 'next/server';
import { COOKIE_INVITACION, opcionesCookieInvitacion, tokenInvitacionValido } from '@/lib/invitacion';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const token = body && typeof body === 'object' ? (body as { token?: unknown }).token : null;
  if (!tokenInvitacionValido(token)) {
    return NextResponse.json({ error: 'Enlace no válido' }, { status: 400 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE_INVITACION, token, opcionesCookieInvitacion(60 * 30));
  return response;
}

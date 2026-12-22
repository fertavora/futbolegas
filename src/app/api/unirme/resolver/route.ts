import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/authSession';
import { extraerTokenInvitacion } from '@/lib/onboarding';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await requireUser();
  if (!session.ok) return session.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }
  const bruto = body && typeof body === 'object' ? (body as { valor?: unknown }).valor : null;
  const token = extraerTokenInvitacion(bruto);
  if (!token) {
    return NextResponse.json({ error: 'Pega un enlace /unirme o el código de invitación' }, { status: 400 });
  }
  return NextResponse.json({ ok: true, token, ruta: `/unirme/${token}` });
}

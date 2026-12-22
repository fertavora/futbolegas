import { NextResponse } from 'next/server';
import { debeEnviarFalloAlServidor } from '@/lib/logErrorCliente';

export async function POST(request: Request) {
  if (!debeEnviarFalloAlServidor(process.env.NODE_ENV)) {
    return new NextResponse(null, { status: 404 });
  }
  const cuerpo = await request.json().catch(() => null);
  console.error('[dev] error de cliente', cuerpo);
  return NextResponse.json({ ok: true });
}

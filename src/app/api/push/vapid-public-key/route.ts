import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/authSession';

// La imagen de QA se construye en GitHub Actions. La clave se lee en cada
// petición, en el proceso del servidor, y no entra en el bundle del cliente.
export const dynamic = 'force-dynamic';

const CLAVE_PUBLICA = /^[A-Za-z0-9_=-]{20,300}$/;

export async function GET() {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() ?? '';
  if (!CLAVE_PUBLICA.test(publicKey)) {
    return NextResponse.json({ configured: false }, { status: 404 });
  }

  return NextResponse.json({ configured: true, publicKey });
}

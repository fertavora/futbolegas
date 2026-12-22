import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/authSession';
import { puedeEnviarPrueba, marcarEnvioPrueba, rechazoDePrueba } from '@/lib/limitePushPrueba';
import { pushInfo } from '@/lib/pushLog';
import { enviarNotificacionDePrueba } from '@/lib/pushEnvio';

export const dynamic = 'force-dynamic';

export async function POST() {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const rechazo = rechazoDePrueba(puedeEnviarPrueba(session.user.id));
  if (rechazo) {
    pushInfo(`prueba limitada espera=${rechazo.segundos}s`);
    return NextResponse.json({ error: rechazo.error }, { status: rechazo.status });
  }

  const resultado = await enviarNotificacionDePrueba(session.supabase, session.user.id);
  if (!resultado.ok) {
    return NextResponse.json({ error: resultado.error }, { status: resultado.status });
  }

  marcarEnvioPrueba(session.user.id);
  pushInfo(`prueba aceptada enviados=${resultado.enviados}`);
  return NextResponse.json({ ok: true, enviados: resultado.enviados });
}

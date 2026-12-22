import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/authSession';
import { ordenarFichasPorNombre } from '@/lib/ordenarFichasPorNombre';

export async function GET() {
  const session = await requireAdmin();
  if (!session.ok) return session.response;

  const { data: rows, error } = await session.supabase
    .from('jugadores')
    .select('id, nombre, dorsal, user_id, posicion_principal, posicion_alternativa, nivel, es_admin');

  if (error) {
    console.error(error.message);
    return NextResponse.json({ error: 'No se pudo cargar la plantilla' }, { status: 500 });
  }

  // localeCompare con sensitivity 'base' no se puede expresar con la collation
  // de Postgres, así que el orden se aplica aquí y no en la consulta.
  const data = ordenarFichasPorNombre((rows ?? []).map(({ user_id, es_admin, ...ficha }) => ({
    ...ficha,
    vinculado: Boolean(user_id),
    es_admin: es_admin === true,
  })));

  return NextResponse.json({ data });
}

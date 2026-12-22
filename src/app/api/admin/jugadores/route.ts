import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminGrupo } from '@/lib/grupoServidor';
import { ordenarFichasPorNombre } from '@/lib/ordenarFichasPorNombre';

export async function GET(request: NextRequest) {
  const session = await requireAdminGrupo(request);
  if (!session.ok) return session.response;

  const miembros = await session.supabase
    .from('grupo_miembros')
    .select('jugador_id, rol, dorsal, nivel, jugadores!inner(id, nombre, user_id, posicion_principal, posicion_alternativa)')
    .eq('grupo_id', session.grupo.id)
    .eq('activo', true);

  if (miembros.error) {
    console.error(miembros.error.message);
    return NextResponse.json({ error: 'No se pudo cargar la plantilla' }, { status: 500 });
  }

  const data = ordenarFichasPorNombre((miembros.data ?? []).flatMap((fila) => {
    const jugador = Array.isArray(fila.jugadores) ? fila.jugadores[0] : fila.jugadores;
    if (!jugador || typeof jugador !== 'object') return [];
    const ficha = jugador as {
      id: number;
      nombre: string;
      user_id: string | null;
      posicion_principal: string | null;
      posicion_alternativa: string | null;
    };
    return [{
      id: ficha.id,
      nombre: ficha.nombre,
      dorsal: fila.dorsal,
      posicion_principal: ficha.posicion_principal,
      posicion_alternativa: ficha.posicion_alternativa,
      nivel: fila.nivel,
      vinculado: Boolean(ficha.user_id),
      es_admin: fila.rol === 'admin',
    }];
  }));

  return NextResponse.json({ data });
}

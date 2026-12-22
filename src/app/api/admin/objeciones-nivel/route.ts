import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminGrupo } from '@/lib/grupoServidor';
import { esNivel, type Nivel } from '@/lib/objecionesNivel';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';

type JugadorEmbed = { id: number; nombre: string; nivel?: Nivel | null; avatar_image?: string | null };

function uno<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export async function GET(request: NextRequest) {
  const session = await requireAdminGrupo(request);
  if (!session.ok) return session.response;

  const { data, error } = await session.supabase
    .from('objeciones_nivel')
    .select(`
      id,
      motivo,
      nivel_actual,
      nivel_sugerido,
      created_at,
      objetado:jugadores!objeciones_nivel_jugador_objetado_id_fkey ( id, nombre, nivel, avatar_image ),
      objetor:jugadores!objeciones_nivel_jugador_objetor_id_fkey ( id, nombre )
    `)
    .eq('estado', 'pendiente')
    .eq('grupo_id', session.grupo.id)
    .order('created_at', { ascending: true });

  if (error) return respuestaErrorSupabase('objeciones admin', error);

  const filas = (data ?? []).flatMap((fila) => {
    const objetado = uno(fila.objetado as JugadorEmbed | JugadorEmbed[] | null);
    const objetor = uno(fila.objetor as { id: number; nombre: string } | { id: number; nombre: string }[] | null);
    if (!objetado || !objetor || !esNivel(fila.nivel_actual) || !esNivel(fila.nivel_sugerido)) return [];
    const nivelJugador = esNivel(objetado.nivel) ? objetado.nivel : null;
    return [{
      id: fila.id as number,
      motivo: typeof fila.motivo === 'string' && fila.motivo.trim() ? fila.motivo : null,
      nivel_actual: fila.nivel_actual,
      nivel_sugerido: fila.nivel_sugerido,
      nivel_jugador: nivelJugador,
      created_at: fila.created_at as string,
      objetado: {
        id: objetado.id,
        nombre: objetado.nombre,
        avatar_image: typeof objetado.avatar_image === 'string' ? objetado.avatar_image : null,
      },
      objetor: { id: objetor.id, nombre: objetor.nombre },
    }];
  });

  return NextResponse.json({ data: filas });
}

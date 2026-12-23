import { requireAdmin } from '@/lib/authSession';
import { requireMiembroGrupo } from '@/lib/grupoServidor';
import { parseCuerpoAlineaciones } from '@/lib/cuerpoAlineaciones';
import { registrarAvisosEquiposArmados } from '@/lib/registrarAvisosEquipos';
import { respuestaCeroFilas, respuestaErrorSupabase, respuestaExcepcionSupabase } from '@/lib/supabaseApiError';
import { escrituraSinFilas } from '@/lib/supabaseLog';
import { NextResponse, NextRequest } from 'next/server';

export async function GET(request: NextRequest, { params }: { params: Promise<{ partidoId: string }> }) {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;
  const { partidoId } = (await params);

  const partidoData = await ctx.supabase
    .from('partidos')
    .select(`
      id,
      fecha,
      equipo1_goles,
      equipo2_goles,
      temporada:temporadas!partidos_temporada_id_fkey(nombre),
      campo_id,
      campo:campos!partidos_campo_id_fkey(id, grupo_id, nombre, direccion, lat, lng, google_maps_url),
      equipo1:equipos!partidos_equipo1_id_fkey(id, nombre, color, camiseta),
      equipo2:equipos!partidos_equipo2_id_fkey(id, nombre, color, camiseta)  
    `)
    .eq('id', partidoId)
    .eq('grupo_id', ctx.grupo.id); 
  
    const alineacionesData = await ctx.supabase
    .from('alineaciones')
    .select(`
      id,
      puntos,
      estado,
      orden_llegada,
      pendiente_confirmacion,
      partido:partidos!alineaciones_partido_id_fkey(id),
      equipo:equipos!alineaciones_equipo_id_fkey(id, nombre, color, camiseta),
      jugador:jugadores!alineaciones_jugador_id_fkey(
        id,
        nombre,
        dorsal,
        avatar_image,
        posicion_principal
      )
    `)
    .eq('partido_id', partidoId);


  if (partidoData.error) {
    return respuestaErrorSupabase('partidos select', partidoData.error);
  }

  if (alineacionesData.error) {
    return respuestaErrorSupabase('alineaciones select', alineacionesData.error);
  }

  if (!partidoData.data || partidoData.data.length === 0) {
    return NextResponse.json({ error: 'Partido not found' }, { status: 404 });
  }

  // Safe to access partidoData.data[0] here after bounds check above
  const customResponse = {
    error: null,
    data: {
      partido: partidoData.data[0],
      alineaciones: alineacionesData.data
    },
    count: null,
    status: alineacionesData.status,
    statusText: alineacionesData.statusText
  }

  return NextResponse.json(customResponse);
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ partidoId: string }> }) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;

  const { partidoId } = (await params);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const equipos = parseCuerpoAlineaciones(body);
  if (!equipos) {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const pedidos = [
    ...equipos.equipo1.jugadores.map((jugador) => ({ jugadorId: jugador.id, equipoId: equipos.equipo1.id })),
    ...equipos.equipo2.jugadores.map((jugador) => ({ jugadorId: jugador.id, equipoId: equipos.equipo2.id })),
  ];

  try {
    const resultados = await Promise.all(pedidos.map(async (pedido) => {
      const resultado = await session.supabase
        .from('alineaciones')
        .update({ equipo_id: pedido.equipoId })
        .eq('partido_id', partidoId)
        .eq('jugador_id', pedido.jugadorId)
        .select('id');
      return { ...resultado, jugadorId: pedido.jugadorId };
    }));

    const conError = resultados.find((resultado) => resultado.error);
    if (conError?.error) {
      return respuestaErrorSupabase('alineaciones update', conError.error);
    }

    const sinFila = resultados.filter((resultado) => escrituraSinFilas(resultado.data, resultado.error));
    if (sinFila.length > 0) {
      const jugadores = sinFila.map((resultado) => resultado.jugadorId).join(', ');
      return respuestaCeroFilas(
        'alineaciones update',
        `no se actualizó el partido ${partidoId} para los jugadores ${jugadores}`,
      );
    }

    const partidoNumero = Number(partidoId);
    if (Number.isInteger(partidoNumero)) {
      await registrarAvisosEquiposArmados(session.supabase, partidoNumero, pedidos);
    }

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return respuestaExcepcionSupabase(error);
  }
}

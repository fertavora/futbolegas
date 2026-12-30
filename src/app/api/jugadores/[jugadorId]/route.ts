import { requireAdminGrupo, requireMiembroGrupo } from '@/lib/grupoServidor';
import { createClient } from '@/lib/supabaseAuthServer';
import { parseJugadorAdmin } from '@/lib/playerOptions';
import { nivelVisiblePara } from '@/lib/visibilidadNivel';
import { titulosDesdeFilas, type FilaTituloCampeon } from '@/lib/titulosCampeon';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';
import { logSupabaseCeroFilas, logSupabaseQueryError } from '@/lib/supabaseLog';
import { NextResponse, NextRequest } from 'next/server';

// Sin nivel: anon no tiene GRANT sobre esa columna. Se añade solo con sesión,
// leyéndola en la RPC (el rol anon no puede seleccionarla).
const COLUMNAS_FICHA = 'id, nombre, dorsal, avatar_image, posicion_principal, posicion_alternativa';

export async function GET(request: NextRequest, { params }: { params: Promise<{ jugadorId: string }> }) {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;
  const { jugadorId } = (await params);
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  const tieneSesion = nivelVisiblePara(Boolean(user));

  const miembro = await ctx.supabase
    .from('grupo_miembros')
    .select('dorsal, nivel')
    .eq('grupo_id', ctx.grupo.id)
    .eq('jugador_id', jugadorId)
    .eq('activo', true)
    .maybeSingle();
  if (!miembro.data && !ctx.superadmin) {
    return NextResponse.json({ error: 'Jugador no encontrado' }, { status: 404 });
  }

  const [jugadorData, titulosData] = await Promise.all([
    ctx.supabase
      .from('jugadores')
      .select(COLUMNAS_FICHA)
      .eq('id', jugadorId),
    ctx.supabase
      .from('campeones_historicos')
      .select('temporada_id, temporadas!inner(nombre, fecha_inicio, fecha_fin)')
      .eq('jugador_id', jugadorId)
      .eq('grupo_id', ctx.grupo.id),
  ]);

  if (jugadorData.error) {
    return respuestaErrorSupabase('jugadores select', jugadorData.error);
  }
  if (titulosData.error) {
    return respuestaErrorSupabase('campeones select', titulosData.error);
  }

  const titulos = titulosDesdeFilas(titulosData.data as FilaTituloCampeon[] | null);
  let data = (jugadorData.data ?? []).map((fila) => ({
    ...fila,
    dorsal: miembro.data?.dorsal ?? fila.dorsal,
    titulos,
  }));
  if (tieneSesion && data.length > 0) {
    const nivel = await auth.rpc('nivel_ficha_jugador', { p_id: Number(jugadorId) });
    if (nivel.error) {
      return respuestaErrorSupabase('nivel ficha', nivel.error);
    }
    data = data.map((fila) => ({ ...fila, nivel: nivel.data ?? null }));
  }

  return NextResponse.json({ ...jugadorData, data });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ jugadorId: string }> }) {
  const session = await requireAdminGrupo(request);
  if (!session.ok) return session.response;

  const { jugadorId } = await params;
  const id = Number(jugadorId);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: 'Jugador no válido' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const parsed = parseJugadorAdmin(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error, field: parsed.field }, { status: 400 });
  }

  const { data, error } = await session.supabase
    .from('jugadores')
    .update(parsed.value)
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error) {
    logSupabaseQueryError('jugadores update', error);
    return NextResponse.json({ error: 'No se pudo guardar el jugador' }, { status: 400 });
  }
  if (!data) {
    logSupabaseCeroFilas('jugadores update', `no se actualizó el jugador ${id}`);
    return NextResponse.json({ error: 'Jugador no encontrado' }, { status: 404 });
  }

  const miembro = await session.supabase
    .from('grupo_miembros')
    .update({ dorsal: parsed.value.dorsal, nivel: parsed.value.nivel })
    .eq('grupo_id', session.grupo.id)
    .eq('jugador_id', id)
    .eq('activo', true)
    .select('jugador_id')
    .maybeSingle();
  if (miembro.error) {
    logSupabaseQueryError('grupo_miembros update', miembro.error);
    return NextResponse.json({ error: 'No se pudo guardar el jugador' }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}

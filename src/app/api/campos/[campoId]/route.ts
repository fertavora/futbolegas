import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminGrupo, requireMiembroGrupo } from '@/lib/grupoServidor';
import { parseCampoEntrada } from '@/lib/camposGrupo';
import { completarUbicacionCampo } from '@/lib/resolverMapsUrl';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { elegirProximoPartido } from '@/lib/proximoPartido';
import { respuestaErrorSupabase, respuestaSiCeroFilas } from '@/lib/supabaseApiError';

export const dynamic = 'force-dynamic';

const SELECT_CAMPO = 'id, grupo_id, nombre, direccion, lat, lng, google_maps_url, notas';

export async function GET(request: NextRequest, { params }: { params: Promise<{ campoId: string }> }) {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;
  const { campoId } = await params;
  const id = Number(campoId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'Campo no encontrado' }, { status: 404 });
  }

  const campo = await ctx.supabase
    .from('campos')
    .select(SELECT_CAMPO)
    .eq('id', id)
    .eq('grupo_id', ctx.grupo.id)
    .maybeSingle();
  if (campo.error) return respuestaErrorSupabase('campos select', campo.error);
  if (!campo.data) {
    return NextResponse.json({ error: 'Campo no encontrado' }, { status: 404 });
  }

  const ahora = nowInLeagueTimezone();
  const partidos = await ctx.supabase
    .from('partidos')
    .select('id, fecha, equipo1_goles, equipo2_goles')
    .eq('grupo_id', ctx.grupo.id)
    .eq('campo_id', id)
    .gt('fecha', ahora)
    .or('equipo1_goles.is.null,equipo2_goles.is.null');
  if (partidos.error) return respuestaErrorSupabase('partidos campo', partidos.error);

  const proximo = elegirProximoPartido(partidos.data ?? [], ahora);

  return NextResponse.json({
    data: campo.data,
    proximo_partido: proximo,
  });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ campoId: string }> }) {
  const ctx = await requireAdminGrupo(request);
  if (!ctx.ok) return ctx.response;
  const { campoId } = await params;
  const id = Number(campoId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'Campo no encontrado' }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }
  const parsed = parseCampoEntrada(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const ubicacion = await completarUbicacionCampo(parsed.value);
  if (!ubicacion.ok) return NextResponse.json({ error: ubicacion.error }, { status: 400 });

  const fila = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const cambios: Record<string, unknown> = { ...ubicacion.value };
  if (!('direccion' in fila)) delete cambios.direccion;

  const actualizado = await ctx.supabase
    .from('campos')
    .update(cambios)
    .eq('id', id)
    .eq('grupo_id', ctx.grupo.id)
    .select(SELECT_CAMPO);
  if (actualizado.error) return respuestaErrorSupabase('campos update', actualizado.error);
  const sinFila = respuestaSiCeroFilas('campos update', actualizado.data, `no se actualizó el campo ${id}`);
  if (sinFila) return sinFila;
  return NextResponse.json({ data: actualizado.data?.[0] ?? null });
}

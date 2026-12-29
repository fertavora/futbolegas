import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminGrupo, requireMiembroGrupo } from '@/lib/grupoServidor';
import { parseCampoEntrada } from '@/lib/camposGrupo';
import { completarUbicacionCampo } from '@/lib/resolverMapsUrl';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';

export const dynamic = 'force-dynamic';

const SELECT_CAMPO = 'id, grupo_id, nombre, direccion, lat, lng, google_maps_url, notas';

export async function GET(request: NextRequest) {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;

  const campos = await ctx.supabase
    .from('campos')
    .select(SELECT_CAMPO)
    .eq('grupo_id', ctx.grupo.id)
    .order('nombre');
  if (campos.error) return respuestaErrorSupabase('campos select', campos.error);

  const grupo = await ctx.supabase
    .from('grupos')
    .select('campo_defecto_id')
    .eq('id', ctx.grupo.id)
    .maybeSingle();
  if (grupo.error) return respuestaErrorSupabase('grupos campo defecto', grupo.error);

  return NextResponse.json({
    data: campos.data ?? [],
    campo_defecto_id: grupo.data?.campo_defecto_id ?? null,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await requireAdminGrupo(request);
  if (!ctx.ok) return ctx.response;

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

  const insertado = await ctx.supabase
    .from('campos')
    .insert({
      grupo_id: ctx.grupo.id,
      ...ubicacion.value,
    })
    .select(SELECT_CAMPO)
    .maybeSingle();
  if (insertado.error) return respuestaErrorSupabase('campos insert', insertado.error);
  if (!insertado.data) {
    return NextResponse.json({ error: 'No se pudo crear el campo' }, { status: 500 });
  }
  return NextResponse.json({ data: insertado.data }, { status: 201 });
}

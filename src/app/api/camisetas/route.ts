import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminGrupo, requireMiembroGrupo } from '@/lib/grupoServidor';
import { parseCamisetaUpdate } from '@/lib/camisetasGrupo';
import { esColorHex } from '@/lib/colorEquipo';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;
  const { data, error } = await ctx.supabase
    .from('camisetas_grupo')
    .select('id, grupo_id, equipo_id, nombre, color, camiseta, orden')
    .eq('grupo_id', ctx.grupo.id)
    .order('orden');
  if (error) return NextResponse.json({ error: 'No se pudieron cargar las camisetas' }, { status: 500 });
  return NextResponse.json({ data: data ?? [] });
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
  const fila = body && typeof body === 'object' ? body as { nombre?: unknown; color?: unknown } : {};
  const nombre = typeof fila.nombre === 'string' ? fila.nombre.trim() : '';
  if (!nombre || !esColorHex(fila.color)) {
    return NextResponse.json({ error: 'Nombre y color de la camiseta no válidos' }, { status: 400 });
  }

  const existentes = await ctx.supabase
    .from('camisetas_grupo')
    .select('orden')
    .eq('grupo_id', ctx.grupo.id)
    .order('orden', { ascending: false })
    .limit(1);
  const orden = Number(existentes.data?.[0]?.orden ?? 0) + 1;

  const equipo = await ctx.supabase
    .from('equipos')
    .insert({ nombre: `${nombre} · ${ctx.grupo.slug} · ${orden}`, color: fila.color, camiseta: null })
    .select('id')
    .single();
  if (equipo.error || !equipo.data) {
    return NextResponse.json({ error: 'No se pudo crear la camiseta' }, { status: 500 });
  }

  const creada = await ctx.supabase
    .from('camisetas_grupo')
    .insert({
      grupo_id: ctx.grupo.id,
      equipo_id: equipo.data.id,
      nombre,
      color: String(fila.color).toUpperCase(),
      orden,
    })
    .select('id, grupo_id, equipo_id, nombre, color, camiseta, orden')
    .single();
  if (creada.error || !creada.data) {
    return NextResponse.json({ error: 'No se pudo crear la camiseta' }, { status: 500 });
  }
  return NextResponse.json({ data: creada.data });
}

export async function PATCH(request: NextRequest) {
  const ctx = await requireAdminGrupo(request);
  if (!ctx.ok) return ctx.response;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }
  const id = body && typeof body === 'object' ? Number((body as { id?: unknown }).id) : NaN;
  if (!Number.isInteger(id) || id < 1) {
    return NextResponse.json({ error: 'Camiseta no válida' }, { status: 400 });
  }
  const parsed = parseCamisetaUpdate(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const actual = await ctx.supabase
    .from('camisetas_grupo')
    .select('id, equipo_id')
    .eq('id', id)
    .eq('grupo_id', ctx.grupo.id)
    .maybeSingle();
  if (!actual.data) return NextResponse.json({ error: 'Camiseta no encontrada' }, { status: 404 });

  const { error } = await ctx.supabase
    .from('camisetas_grupo')
    .update(parsed.value)
    .eq('id', id)
    .eq('grupo_id', ctx.grupo.id);
  if (error) return NextResponse.json({ error: 'No se pudo guardar la camiseta' }, { status: 500 });

  const equipoPatch: { nombre?: string; color?: string } = {};
  if (parsed.value.nombre) equipoPatch.nombre = `${parsed.value.nombre} · ${ctx.grupo.slug}`;
  if (parsed.value.color) equipoPatch.color = parsed.value.color;
  if (Object.keys(equipoPatch).length > 0) {
    await ctx.supabase.from('equipos').update(equipoPatch).eq('id', actual.data.equipo_id);
  }
  return NextResponse.json({ ok: true });
}

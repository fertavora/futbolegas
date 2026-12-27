import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminGrupo } from '@/lib/grupoServidor';
import {
  abrirTemporadaGrupo,
  cerrarTemporadaGrupo,
  listarTemporadasGrupo,
  renombrarTemporadaGrupo,
  temporadaActivaGrupo,
} from '@/lib/temporadasGrupo';
import { nombreTemporadaPorDefecto } from '@/lib/temporadas';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const ctx = await requireAdminGrupo(request);
  if (!ctx.ok) return ctx.response;

  const [temporadas, activa] = await Promise.all([
    listarTemporadasGrupo(ctx.supabase, ctx.grupo.id),
    temporadaActivaGrupo(ctx.supabase, ctx.grupo.id),
  ]);

  return NextResponse.json({
    data: temporadas,
    activaId: activa?.id ?? null,
    nombrePorDefecto: nombreTemporadaPorDefecto(),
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
  const fila = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const resultado = await abrirTemporadaGrupo(
    ctx.supabase,
    ctx.grupo.id,
    fila.nombre,
    fila.confirmar_cierre === true,
  );
  if (!resultado.ok) {
    return NextResponse.json(
      { error: resultado.error, codigo: resultado.codigo },
      { status: resultado.status },
    );
  }
  return NextResponse.json({ ok: true, temporada: resultado.temporada });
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
  const fila = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const temporadaId = Number(fila.id ?? fila.temporada_id);
  const accion = fila.accion;

  const resultado = accion === 'cerrar'
    ? await cerrarTemporadaGrupo(ctx.supabase, ctx.grupo.id, temporadaId, fila.confirmar === true)
    : accion === 'renombrar'
      ? await renombrarTemporadaGrupo(ctx.supabase, ctx.grupo.id, temporadaId, fila.nombre)
      : { ok: false as const, status: 400, error: 'Acción no válida' };

  if (!resultado.ok) {
    return NextResponse.json(
      { error: resultado.error, codigo: resultado.codigo },
      { status: resultado.status },
    );
  }
  return NextResponse.json({ ok: true, temporada: resultado.temporada });
}

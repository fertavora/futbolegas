import { NextResponse, type NextRequest } from 'next/server';
import { requireSuperadmin } from '@/lib/grupoServidor';
import { confirmacionEliminarGrupo } from '@/lib/grupo';

export const dynamic = 'force-dynamic';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ grupoId: string }> }) {
  const session = await requireSuperadmin();
  if (!session.ok) return session.response;
  const grupoId = Number((await params).grupoId);
  if (!Number.isInteger(grupoId) || grupoId < 1) {
    return NextResponse.json({ error: 'Grupo no válido' }, { status: 400 });
  }

  const grupo = await session.supabase
    .from('grupos')
    .select('id, slug, nombre, escudo_url, archivado_at, cupo_titulares')
    .eq('id', grupoId)
    .maybeSingle();
  if (!grupo.data) {
    return NextResponse.json({ error: 'Grupo no encontrado' }, { status: 404 });
  }

  const miembros = await session.supabase
    .from('grupo_miembros')
    .select('jugador_id, rol, dorsal, activo, jugadores!inner(id, nombre, user_id)')
    .eq('grupo_id', grupoId)
    .order('rol');

  return NextResponse.json({ grupo: grupo.data, miembros: miembros.data ?? [] });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ grupoId: string }> }) {
  const session = await requireSuperadmin();
  if (!session.ok) return session.response;
  const grupoId = Number((await params).grupoId);
  if (!Number.isInteger(grupoId) || grupoId < 1) {
    return NextResponse.json({ error: 'Grupo no válido' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }
  const record = body && typeof body === 'object' ? body as Record<string, unknown> : {};

  if (record.archivar === true || record.archivar === false) {
    const { error } = await session.supabase
      .from('grupos')
      .update({ archivado_at: record.archivar ? new Date().toISOString() : null })
      .eq('id', grupoId);
    if (error) return NextResponse.json({ error: 'No se pudo archivar el grupo' }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  const jugadorId = Number(record.jugador_id);
  const rol = record.rol;
  if (!Number.isInteger(jugadorId) || (rol !== 'admin' && rol !== 'jugador')) {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const { error } = await session.supabase
    .from('grupo_miembros')
    .update({ rol })
    .eq('grupo_id', grupoId)
    .eq('jugador_id', jugadorId);
  if (error) return NextResponse.json({ error: 'No se pudo cambiar el rol' }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ grupoId: string }> }) {
  const session = await requireSuperadmin();
  if (!session.ok) return session.response;
  const grupoId = Number((await params).grupoId);
  if (!Number.isInteger(grupoId) || grupoId < 1) {
    return NextResponse.json({ error: 'Grupo no válido' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }
  const confirmacion = body && typeof body === 'object'
    ? String((body as { confirmacion?: unknown }).confirmacion ?? '')
    : '';

  const grupo = await session.supabase.from('grupos').select('nombre').eq('id', grupoId).maybeSingle();
  if (!grupo.data) {
    return NextResponse.json({ error: 'Grupo no encontrado' }, { status: 404 });
  }
  if (!confirmacionEliminarGrupo(String(grupo.data.nombre), confirmacion)) {
    return NextResponse.json({ error: 'Escribe el nombre del grupo para confirmar' }, { status: 400 });
  }

  const { error } = await session.supabase.from('grupos').delete().eq('id', grupoId);
  if (error) return NextResponse.json({ error: 'No se pudo eliminar el grupo' }, { status: 500 });
  return NextResponse.json({ ok: true });
}

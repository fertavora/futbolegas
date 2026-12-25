import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminGrupo, requireMiembroGrupo } from '@/lib/grupoServidor';
import { parseCupoTitulares } from '@/lib/crearGrupo';
import { parseSistemaPuntos, sistemaPuntosCambio } from '@/lib/sistemaPuntos';
import { confirmacionEliminarGrupo } from '@/lib/grupo';
import { parseCampoId } from '@/lib/camposGrupo';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;
  if (!ctx.adminGrupo) {
    return NextResponse.json({ error: 'No tienes permiso' }, { status: 403 });
  }

  const grupo = await ctx.supabase
    .from('grupos')
    .select('id, slug, nombre, escudo_url, dia_semana, hora_habitual, cupo_titulares, puntos_victoria, puntos_empate, puntos_derrota, archivado_at, campo_defecto_id')
    .eq('id', ctx.grupo.id)
    .maybeSingle();
  if (!grupo.data) {
    return NextResponse.json({ error: 'Grupo no encontrado' }, { status: 404 });
  }

  const camisetas = await ctx.supabase
    .from('camisetas_grupo')
    .select('id, grupo_id, equipo_id, nombre, color, camiseta, orden')
    .eq('grupo_id', ctx.grupo.id)
    .order('orden');

  const miembros = await ctx.supabase
    .from('grupo_miembros')
    .select('jugador_id, rol, activo, jugadores!inner(id, nombre)')
    .eq('grupo_id', ctx.grupo.id)
    .eq('activo', true)
    .order('rol');

  const temporadas = await ctx.supabase
    .from('temporadas')
    .select('id, nombre, fecha_inicio, fecha_fin')
    .eq('grupo_id', ctx.grupo.id)
    .order('fecha_inicio', { ascending: false });

  const campos = await ctx.supabase
    .from('campos')
    .select('id, grupo_id, nombre, direccion, lat, lng, google_maps_url, notas')
    .eq('grupo_id', ctx.grupo.id)
    .order('nombre');

  return NextResponse.json({
    grupo: grupo.data,
    camisetas: camisetas.data ?? [],
    miembros: miembros.data ?? [],
    temporadas: temporadas.data ?? [],
    campos: campos.data ?? [],
  });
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

  if (fila.seccion === 'general') {
    const nombre = typeof fila.nombre === 'string' ? fila.nombre.trim() : '';
    if (nombre.length < 2) {
      return NextResponse.json({ error: 'El nombre del grupo no es válido' }, { status: 400 });
    }
    const cupo = parseCupoTitulares(fila.cupo_titulares);
    if (cupo == null) {
      return NextResponse.json({ error: 'El cupo de titulares tiene que ser un número par entre 4 y 22' }, { status: 400 });
    }
    const hora = typeof fila.hora_habitual === 'string' ? fila.hora_habitual.trim() : '';
    if (hora && !/^\d{2}:\d{2}(?::\d{2})?$/.test(hora)) {
      return NextResponse.json({ error: 'La hora habitual no es válida' }, { status: 400 });
    }
    const { error } = await ctx.supabase
      .from('grupos')
      .update({
        nombre,
        escudo_url: typeof fila.escudo_url === 'string' && fila.escudo_url.trim() ? fila.escudo_url.trim() : null,
        dia_semana: typeof fila.dia_semana === 'string' && fila.dia_semana.trim() ? fila.dia_semana.trim() : null,
        hora_habitual: hora ? hora.slice(0, 5) : null,
        cupo_titulares: cupo,
      })
      .eq('id', ctx.grupo.id);
    if (error) return NextResponse.json({ error: 'No se pudo guardar la configuración' }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (fila.seccion === 'campo') {
    const campoId = parseCampoId(fila.campo_defecto_id);
    if (campoId === undefined) {
      return NextResponse.json({ error: 'El campo habitual no es válido' }, { status: 400 });
    }
    if (campoId != null) {
      const campo = await ctx.supabase
        .from('campos')
        .select('id')
        .eq('id', campoId)
        .eq('grupo_id', ctx.grupo.id)
        .maybeSingle();
      if (!campo.data) {
        return NextResponse.json({ error: 'Ese campo no pertenece a este grupo' }, { status: 400 });
      }
    }
    const { error } = await ctx.supabase
      .from('grupos')
      .update({ campo_defecto_id: campoId })
      .eq('id', ctx.grupo.id);
    if (error) return NextResponse.json({ error: 'No se pudo guardar el campo habitual' }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (fila.seccion === 'puntos') {
    const parsed = parseSistemaPuntos(fila);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const actual = {
      puntos_victoria: ctx.grupo.puntos_victoria,
      puntos_empate: ctx.grupo.puntos_empate,
      puntos_derrota: ctx.grupo.puntos_derrota,
    };
    if (sistemaPuntosCambio(actual, parsed.value) && fila.confirmar !== true) {
      return NextResponse.json({
        error: 'Confirma que se recalculará la clasificación de la temporada activa',
        codigo: 'confirmar_recalculo',
      }, { status: 409 });
    }
    if (!sistemaPuntosCambio(actual, parsed.value)) {
      return NextResponse.json({ ok: true });
    }
    const recalc = await ctx.supabase.rpc('guardar_sistema_puntos', {
      p_grupo_id: ctx.grupo.id,
      p_victoria: parsed.value.puntos_victoria,
      p_empate: parsed.value.puntos_empate,
      p_derrota: parsed.value.puntos_derrota,
    });
    if (recalc.error || !(recalc.data as { ok?: boolean } | null)?.ok) {
      return NextResponse.json({ error: 'No se pudo guardar el sistema de puntos ni recalcular la clasificación' }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (fila.seccion === 'admin') {
    const jugadorId = Number(fila.jugador_id);
    const rol = fila.rol;
    if (!Number.isInteger(jugadorId) || (rol !== 'admin' && rol !== 'jugador')) {
      return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
    }
    if (rol === 'jugador') {
      const admins = await ctx.supabase
        .from('grupo_miembros')
        .select('jugador_id')
        .eq('grupo_id', ctx.grupo.id)
        .eq('rol', 'admin')
        .eq('activo', true);
      const ids = (admins.data ?? []).map((item) => Number(item.jugador_id));
      if (ids.length <= 1 && ids.includes(jugadorId)) {
        return NextResponse.json({ error: 'El grupo necesita al menos un administrador' }, { status: 409 });
      }
    }
    const { error } = await ctx.supabase
      .from('grupo_miembros')
      .update({ rol })
      .eq('grupo_id', ctx.grupo.id)
      .eq('jugador_id', jugadorId);
    if (error) return NextResponse.json({ error: 'No se pudo cambiar el rol' }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (fila.seccion === 'temporada') {
    const accion = fila.accion;
    const hoy = new Date().toISOString().slice(0, 10);
    if (accion === 'cerrar') {
      const temporadaId = Number(fila.temporada_id);
      if (!Number.isInteger(temporadaId)) {
        return NextResponse.json({ error: 'Temporada no válida' }, { status: 400 });
      }
      const { error } = await ctx.supabase
        .from('temporadas')
        .update({ fecha_fin: hoy })
        .eq('id', temporadaId)
        .eq('grupo_id', ctx.grupo.id);
      if (error) return NextResponse.json({ error: 'No se pudo cerrar la temporada' }, { status: 500 });
      return NextResponse.json({ ok: true });
    }
    if (accion === 'abrir') {
      const nombre = typeof fila.nombre === 'string' && fila.nombre.trim()
        ? fila.nombre.trim()
        : `Temporada ${hoy.slice(0, 4)}`;
      const fin = `${Number(hoy.slice(0, 4)) + 1}-06-30`;
      const { error } = await ctx.supabase
        .from('temporadas')
        .insert({
          nombre,
          fecha_inicio: hoy,
          fecha_fin: fin,
          grupo_id: ctx.grupo.id,
        });
      if (error) return NextResponse.json({ error: 'No se pudo abrir la temporada' }, { status: 500 });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 });
  }

  if (fila.seccion === 'archivar') {
    const confirmacion = typeof fila.confirmacion === 'string' ? fila.confirmacion : '';
    if (!confirmacionEliminarGrupo(ctx.grupo.nombre, confirmacion)) {
      return NextResponse.json({ error: 'Escribe el nombre del grupo para confirmar' }, { status: 400 });
    }
    const { error } = await ctx.supabase
      .from('grupos')
      .update({ archivado_at: new Date().toISOString() })
      .eq('id', ctx.grupo.id);
    if (error) return NextResponse.json({ error: 'No se pudo archivar el grupo' }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
}

import { NextResponse, type NextRequest } from 'next/server';
import { requireUser } from '@/lib/authSession';
import {
  accionEnFicha,
  mensajeObjecionCooldown,
  mensajeObjecionDuplicada,
  validarAltaObjecion,
  type CodigoObjecion,
} from '@/lib/objecionesNivel';
import { cargarContextoObjecion } from '@/lib/objecionesNivelServer';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';

function idJugador(valor: string): number | null {
  const id = Number(valor);
  if (!Number.isInteger(id) || id < 1) return null;
  return id;
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ jugadorId: string }> }) {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const { jugadorId } = await params;
  const id = idJugador(jugadorId);
  if (id == null) {
    return NextResponse.json({ error: 'Jugador no válido' }, { status: 400 });
  }

  const cargado = await cargarContextoObjecion(session, id);
  if (!cargado.ok) return cargado.response;

  const accion = accionEnFicha(cargado.contexto);
  return NextResponse.json({ accion });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ jugadorId: string }> }) {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const { jugadorId } = await params;
  const id = idJugador(jugadorId);
  if (id == null) {
    return NextResponse.json({ error: 'Jugador no válido' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const record = body && typeof body === 'object' ? body as Record<string, unknown> : null;
  if (!record) {
    return NextResponse.json({ error: 'Datos no válidos' }, { status: 400 });
  }

  const cargado = await cargarContextoObjecion(session, id);
  if (!cargado.ok) return cargado.response;
  const contexto = cargado.contexto;

  const validado = validarAltaObjecion({
    esAdmin: contexto.esAdmin,
    tieneFicha: contexto.tieneFicha,
    esPropio: contexto.esPropio,
    nivelObjetado: contexto.nivelObjetado,
    nivelSugerido: record.nivel_sugerido,
    motivo: 'motivo' in record ? record.motivo : null,
    yaPendiente: contexto.yaPendiente,
    enCooldown: contexto.enCooldown,
    nombreObjetado: contexto.nombreObjetado,
  });
  if (!validado.ok) {
    return NextResponse.json({ error: validado.error, code: validado.code }, { status: validado.status });
  }

  const creada = await session.supabase.rpc('crear_objecion_nivel', {
    p_jugador_objetado_id: id,
    p_nivel_sugerido: validado.nivelSugerido,
    p_motivo: validado.motivo,
  });

  if (creada.error) {
    return respuestaErrorSupabase('objecion insert', creada.error);
  }

  const resultado = creada.data as { ok?: boolean; code?: string } | null;
  if (!resultado?.ok) {
    return respuestaCodigoObjecion(resultado?.code, contexto.nombreObjetado);
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}

function respuestaCodigoObjecion(code: string | undefined, nombre: string) {
  const estado: Record<string, number> = {
    unauthorized: 401,
    admin: 403,
    sin_ficha: 403,
    propio: 403,
    no_encontrado: 404,
    duplicada: 409,
    cooldown: 429,
  };
  const status = estado[code ?? ''] ?? 400;
  let error = 'No se pudo enviar la objeción';
  if (code === 'duplicada') error = mensajeObjecionDuplicada(nombre);
  if (code === 'cooldown') error = mensajeObjecionCooldown(nombre);
  if (code === 'propio') error = 'No puedes objetar tu propio nivel';
  if (code === 'admin') error = 'Un administrador no objeta niveles';
  if (code === 'sin_ficha') error = 'No hay un jugador vinculado a esta cuenta';
  if (code === 'sin_nivel') error = 'Este jugador no tiene nivel asignado';
  if (code === 'nivel_sugerido') error = 'Elige otro nivel';
  if (code === 'motivo') error = 'El motivo admite 200 caracteres como máximo';
  if (code === 'no_encontrado') error = 'Jugador no encontrado';
  return NextResponse.json({ error, code: code as CodigoObjecion | undefined }, { status });
}

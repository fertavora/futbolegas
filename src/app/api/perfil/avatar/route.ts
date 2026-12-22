import { NextRequest, NextResponse } from 'next/server';
import {
  BUCKET_AVATARES,
  MENSAJE_FORMATO,
  MENSAJE_QUITAR,
  MENSAJE_SUBIDA,
  MENSAJE_SUBIDA_GRANDE,
  objetoAvatarPropio,
  rutaObjetoAvatar,
  TAMANO_SUBIDA_MAX_BYTES,
  validarSubidaAvatar,
} from '@/lib/avatarPerfil';
import { requireUser, type SessionOk } from '@/lib/authSession';
import { PERFIL_COLUMNS } from '@/lib/columnasPerfil';
import { LOGO_AVATAR_FILENAME } from '@/lib/jugadorAvatar';
import { respuestaErrorSupabase } from '@/lib/supabaseApiError';
import { isSupabaseConnectionError } from '@/lib/supabaseLog';

type Cliente = SessionOk['supabase'];

async function fichaDe(session: SessionOk) {
  return session.supabase
    .from('jugadores')
    .select(PERFIL_COLUMNS)
    .eq('user_id', session.user.id)
    .maybeSingle();
}

async function borrarObjeto(supabase: Cliente, objeto: string | null) {
  if (!objeto) return;
  try {
    const { error } = await supabase.storage.from(BUCKET_AVATARES).remove([objeto]);
    if (error && !isSupabaseConnectionError(error)) console.error(error.message);
  } catch (error) {
    if (!isSupabaseConnectionError(error)) {
      console.error(error instanceof Error ? error.message : 'no se pudo borrar el avatar');
    }
  }
}

function respuestaFallo(error: unknown, mensaje: string) {
  if (isSupabaseConnectionError(error)) {
    return respuestaErrorSupabase('perfil avatar', error);
  }
  return NextResponse.json({ error: mensaje }, { status: 500 });
}

export async function POST(request: NextRequest) {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const largo = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(largo) && largo > TAMANO_SUBIDA_MAX_BYTES + 64 * 1024) {
    return NextResponse.json({ error: MENSAJE_SUBIDA_GRANDE }, { status: 400 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: MENSAJE_FORMATO }, { status: 400 });
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: MENSAJE_FORMATO }, { status: 400 });
  }

  const validado = validarSubidaAvatar({ type: file.type, size: file.size });
  if (!validado.ok) {
    return NextResponse.json({ error: validado.error }, { status: 400 });
  }

  const actual = await fichaDe(session);
  if (actual.error) {
    if (isSupabaseConnectionError(actual.error)) {
      return respuestaErrorSupabase('perfil avatar select', actual.error);
    }
    return NextResponse.json({ error: MENSAJE_SUBIDA }, { status: 500 });
  }
  if (!actual.data) {
    return NextResponse.json({ error: 'No hay un jugador vinculado a esta cuenta' }, { status: 404 });
  }

  const jugadorId = actual.data.id;
  const { objeto, columna } = rutaObjetoAvatar(jugadorId, Date.now(), validado.extension);
  const bytes = Buffer.from(await file.arrayBuffer());
  const subida = await session.supabase.storage.from(BUCKET_AVATARES).upload(objeto, bytes, {
    contentType: validado.mime,
    upsert: false,
  });
  if (subida.error) {
    if (isSupabaseConnectionError(subida.error)) {
      return respuestaErrorSupabase('perfil avatar upload', subida.error);
    }
    console.error(subida.error.message);
    const texto = subida.error.message.toLowerCase();
    if (texto.includes('mime') || texto.includes('invalid')) {
      return NextResponse.json({ error: MENSAJE_FORMATO }, { status: 400 });
    }
    if (texto.includes('size') || texto.includes('exceeded') || texto.includes('large')) {
      return NextResponse.json({ error: MENSAJE_SUBIDA_GRANDE }, { status: 400 });
    }
    return NextResponse.json({ error: MENSAJE_SUBIDA }, { status: 500 });
  }

  const updated = await session.supabase
    .from('jugadores')
    .update({ avatar_image: columna })
    .eq('user_id', session.user.id)
    .select(PERFIL_COLUMNS)
    .maybeSingle();

  if (updated.error || !updated.data) {
    await borrarObjeto(session.supabase, objeto);
    if (updated.error) return respuestaFallo(updated.error, MENSAJE_SUBIDA);
    return NextResponse.json({ error: 'No hay un jugador vinculado a esta cuenta' }, { status: 404 });
  }

  const anterior = objetoAvatarPropio(actual.data.avatar_image, jugadorId);
  if (anterior && anterior !== objeto) {
    await borrarObjeto(session.supabase, anterior);
  }

  return NextResponse.json({ data: updated.data });
}

export async function DELETE() {
  const session = await requireUser();
  if (!session.ok) return session.response;

  const actual = await fichaDe(session);
  if (actual.error) {
    if (isSupabaseConnectionError(actual.error)) {
      return respuestaErrorSupabase('perfil avatar select', actual.error);
    }
    return NextResponse.json({ error: MENSAJE_QUITAR }, { status: 500 });
  }
  if (!actual.data) {
    return NextResponse.json({ error: 'No hay un jugador vinculado a esta cuenta' }, { status: 404 });
  }

  const jugadorId = actual.data.id;
  const objeto = objetoAvatarPropio(actual.data.avatar_image, jugadorId);

  if (actual.data.avatar_image === LOGO_AVATAR_FILENAME) {
    return NextResponse.json({ data: actual.data });
  }

  const updated = await session.supabase
    .from('jugadores')
    .update({ avatar_image: LOGO_AVATAR_FILENAME })
    .eq('user_id', session.user.id)
    .select(PERFIL_COLUMNS)
    .maybeSingle();

  if (updated.error || !updated.data) {
    if (updated.error) return respuestaFallo(updated.error, MENSAJE_QUITAR);
    return NextResponse.json({ error: 'No hay un jugador vinculado a esta cuenta' }, { status: 404 });
  }

  await borrarObjeto(session.supabase, objeto);
  return NextResponse.json({ data: updated.data });
}

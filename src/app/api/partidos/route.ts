import { requireAdmin } from '@/lib/authSession';
import { requireMiembroGrupo, getTemporadaActualIdGrupo } from '@/lib/grupoServidor';
import { nowInLeagueTimezone } from '@/lib/dateUtils';
import { elegirProximoPartido } from '@/lib/proximoPartido';
import { partidoResultadoPendiente, ultimosPartidos } from '@/lib/resumenEscritorio';
import { mismaHoraLiga, notificarPartidoCreado, partidoCreadoDesdeInsert } from '@/lib/notificaciones';
import { enviarPushDeEvento, programarPush } from '@/lib/pushEnvio';
import { fechaTexto, mensajeCambioHora, mensajePartidoCreado } from '@/lib/pushMensajes';
import { respuestaErrorSupabase, respuestaExcepcionSupabase, respuestaSiCeroFilas } from '@/lib/supabaseApiError';
import { isSupabaseConnectionError, logSupabaseQueryError } from '@/lib/supabaseLog';
import { after, NextResponse, NextRequest } from 'next/server';
import { parseCampoId } from '@/lib/camposGrupo';

const SELECT_CAMPO_PARTIDO = 'campo_id, campo:campos!partidos_campo_id_fkey(id, grupo_id, nombre, direccion, lat, lng, google_maps_url)';

const UNIQUE_VIOLATION = '23505';

function respuestaEscrituraPartido(operacion: string, error: { code?: string }) {
  if (isSupabaseConnectionError(error)) {
    return respuestaErrorSupabase(operacion, error);
  }
  if (error.code === UNIQUE_VIOLATION) {
    logSupabaseQueryError(operacion, error);
    return NextResponse.json({ error: 'Ya existe un partido en esa fecha y hora' }, { status: 409 });
  }
  return respuestaErrorSupabase(operacion, error);
}

export async function GET(request: NextRequest) {
  try {
  return await leerPartidos(request);
  } catch (error) {
    return respuestaExcepcionSupabase(error);
  }
}

async function leerPartidos(request: NextRequest) {
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;
  const supabase = ctx.supabase;

  // `fecha` is stored as wall-clock time in the league's timezone (Europe/Madrid),
  // so "now" must be computed in that same timezone rather than the host process's
  // own (e.g. UTC on Vercel) — otherwise a match happening today can be excluded
  // from both "next" and "last" once its time passes, or linger in "next" after
  // it already started.
  const nowLocalISO: string = nowInLeagueTimezone();

  const searchParams = request.nextUrl.searchParams;
  const temporadaIdParam = searchParams.get('temporadaId');
  const parsed = temporadaIdParam ? parseInt(temporadaIdParam, 10) : NaN;
  const temporadaActualId = !isNaN(parsed) ? parsed : await getTemporadaActualIdGrupo(supabase, ctx.grupo.id);

  if (temporadaActualId === null) {
    return NextResponse.json(
      { error: 'No current temporada found' },
      { status: 404 }
    );
  }

  const partidosQuery = `
    id,
    fecha,
    equipo1_goles,
    equipo2_goles,
    ${SELECT_CAMPO_PARTIDO},
    equipo1:equipos!partidos_equipo1_id_fkey(id, nombre, color, camiseta),
    equipo2:equipos!partidos_equipo2_id_fkey(id, nombre, color, camiseta),
    temporada_id,
    temporada:temporadas!partidos_temporada_id_fkey (nombre)
  `

  if (searchParams.get('filter')) {
    const filter = searchParams.get('filter');

    if(filter === 'next') {
      // Un partido con los dos marcadores guardados ya no es el próximo,
      // aunque su hora siga por delante. El 0-0 cuenta: solo null es «sin resultado».
      // El orden lo decide elegirProximoPartido: el futuro más cercano, como Inicio.
      const partidosData = await supabase
      .from('partidos')
      .select(partidosQuery)
      .gt('fecha', nowLocalISO)
      .eq('temporada_id', temporadaActualId)
      .eq('grupo_id', ctx.grupo.id)
      .or('equipo1_goles.is.null,equipo2_goles.is.null');

      if (partidosData.error) {
        return respuestaErrorSupabase('partidos select', partidosData.error);
      }

      const elegido = elegirProximoPartido(partidosData.data ?? [], nowLocalISO);
      return NextResponse.json({ ...partidosData, data: elegido ? [elegido] : [] });
    } else if (filter === 'last') {
      // Not scoped to temporadaActualId: the most recent past match may belong
      // to a previous season (e.g. right after a new season starts).
      const partidosData = await supabase
      .from('partidos')
      .select(partidosQuery)
      .eq('grupo_id', ctx.grupo.id)
      .lt('fecha', nowLocalISO)
      .order('fecha', {ascending: false})
      .limit(1);

      if (partidosData.error) {
        return respuestaErrorSupabase('partidos select', partidosData.error);
      }

      return NextResponse.json(partidosData);
    } else if (filter === 'ultimos' || filter === 'pendiente') {
      // Sin temporada: el último resultado puede ser de la temporada anterior,
      // igual que filter=last. La regla de los cinco y del pendiente vive en
      // resumenEscritorio.
      const partidosData = await supabase
        .from('partidos')
        .select(partidosQuery)
        .eq('grupo_id', ctx.grupo.id)
        .lt('fecha', nowLocalISO)
        .order('fecha', { ascending: false });

      if (partidosData.error) {
        return respuestaErrorSupabase('partidos select', partidosData.error);
      }

      const filas = partidosData.data ?? [];
      const data = filter === 'ultimos'
        ? ultimosPartidos(filas, nowLocalISO)
        : [partidoResultadoPendiente(filas, nowLocalISO)].filter((partido) => partido != null);
      return NextResponse.json({ ...partidosData, data });
    } else {
      return NextResponse.json({ message: 'Query params are not correct' }, { status: 400 });
    }
  } else {
    const partidosData = await supabase
      .from('partidos')
      .select(partidosQuery)
      .eq('temporada_id', temporadaActualId)
      .eq('grupo_id', ctx.grupo.id)
      .order('fecha', {ascending: false});

    if (partidosData.error) {
      return respuestaErrorSupabase('partidos select', partidosData.error);
    }

    return NextResponse.json(partidosData);
  }
}


export async function POST(request: NextRequest) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;

  let temporadaId: number | null;
  try {
    temporadaId = await getTemporadaActualIdGrupo(session.supabase, ctx.grupo.id);
  } catch (error) {
    return respuestaExcepcionSupabase(error);
  }
  if (temporadaId === null) {
    return NextResponse.json(
      { error: 'No current temporada found' },
      { status: 404 }
    );
  }
  const body = await request.json();

  const campoPedido = parseCampoId(body.campo_id);
  if (body.campo_id !== undefined && body.campo_id !== null && body.campo_id !== '' && campoPedido === undefined) {
    return NextResponse.json({ error: 'El campo no es válido' }, { status: 400 });
  }
  let campoId: number | null = campoPedido === undefined ? null : campoPedido;
  if (campoPedido === undefined) {
    const grupoCampo = await session.supabase
      .from('grupos')
      .select('campo_defecto_id')
      .eq('id', ctx.grupo.id)
      .maybeSingle();
    campoId = grupoCampo.data?.campo_defecto_id != null ? Number(grupoCampo.data.campo_defecto_id) : null;
  }
  if (campoId != null) {
    const campo = await session.supabase
      .from('campos')
      .select('id')
      .eq('id', campoId)
      .eq('grupo_id', ctx.grupo.id)
      .maybeSingle();
    if (!campo.data) {
      return NextResponse.json({ error: 'Ese campo no pertenece a este grupo' }, { status: 400 });
    }
  }

  const camisetas = await session.supabase
    .from('camisetas_grupo')
    .select('equipo_id, orden')
    .eq('grupo_id', ctx.grupo.id)
    .order('orden');
  const idsCamiseta = (camisetas.data ?? []).map((fila) => Number(fila.equipo_id)).filter((id) => Number.isInteger(id));
  const equipo1Id = idsCamiseta[0] ?? 3;
  const equipo2Id = idsCamiseta[1] ?? 4;

  const newPartido = await session.supabase
    .from('partidos')
    .insert([
      {
        fecha: body.date,
        temporada_id: temporadaId,
        grupo_id: ctx.grupo.id,
        equipo1_id: equipo1Id,
        equipo2_id: equipo2Id,
        // Null explícito: un partido nuevo no tiene resultado. El esquema
        // inicial dejaba DEFAULT 0 y la ficha lo daba por jugado.
        equipo1_goles: null,
        equipo2_goles: null,
        campo_id: campoId,
      }
    ])
    .select();

  if(newPartido.error) {
    return respuestaEscrituraPartido('partidos insert', newPartido.error);
  }

  const creado = partidoCreadoDesdeInsert(newPartido.data);
  if (creado) {
    // after() keeps the webhook and the push alive on Vercel after the response.
    // A failed notification must not fail the insert. Sin claves VAPID el push
    // no se envía y el partido se crea igual.
    after(() =>
      notificarPartidoCreado(creado, ctx.grupo.slug).catch(() => {
        console.error('Notificación de partido falló');
      }),
    );
    await programarPush(session.supabase, (cliente) => enviarPushDeEvento(
      cliente,
      mensajePartidoCreado(creado.fecha),
      { tipo: 'partido_creado' },
      creado.id,
    ));
  }

  return NextResponse.json(newPartido.data);
}

export async function PATCH(request: NextRequest) {
  const session = await requireAdmin();
  if (!session.ok) return session.response;
  const ctx = await requireMiembroGrupo(request);
  if (!ctx.ok) return ctx.response;

  const body = await request.json();
  const { id, date } = body;
  const campoPedido = parseCampoId(body.campo_id);
  const cambiaCampo = body.campo_id !== undefined;

  if (!id || (!date && !cambiaCampo)) {
    return NextResponse.json({ error: 'Missing id or date' }, { status: 400 });
  }

  if (date && isNaN(Date.parse(date))) {
    return NextResponse.json({ error: 'Invalid date format' }, { status: 400 });
  }

  if (cambiaCampo && body.campo_id !== null && body.campo_id !== '' && campoPedido === undefined) {
    return NextResponse.json({ error: 'El campo no es válido' }, { status: 400 });
  }
  if (cambiaCampo && campoPedido != null) {
    const campo = await session.supabase
      .from('campos')
      .select('id')
      .eq('id', campoPedido)
      .eq('grupo_id', ctx.grupo.id)
      .maybeSingle();
    if (!campo.data) {
      return NextResponse.json({ error: 'Ese campo no pertenece a este grupo' }, { status: 400 });
    }
  }

  const anterior = await session.supabase
    .from('partidos')
    .select('fecha')
    .eq('id', id)
    .eq('grupo_id', ctx.grupo.id)
    .maybeSingle();

  const cambios: { fecha?: string; campo_id?: number | null } = {};
  if (date) cambios.fecha = date;
  if (cambiaCampo) cambios.campo_id = campoPedido ?? null;

  const updatedPartido = await session.supabase
    .from('partidos')
    .update(cambios)
    .eq('id', id)
    .eq('grupo_id', ctx.grupo.id)
    .select();

  if (updatedPartido.error) {
    return respuestaEscrituraPartido('partidos update', updatedPartido.error);
  }
  const sinFila = respuestaSiCeroFilas(
    'partidos update',
    updatedPartido.data,
    `no se actualizó la fecha del partido ${id}`,
  );
  if (sinFila) return sinFila;

  const fechaAnterior = fechaTexto(anterior.data?.fecha);
  const partidoId = Number(id);
  if (
    date
    && fechaAnterior
    && !mismaHoraLiga(fechaAnterior, date)
    && Number.isInteger(partidoId)
  ) {
    await programarPush(session.supabase, (cliente) => enviarPushDeEvento(
      cliente,
      mensajeCambioHora(date, partidoId),
      { tipo: 'cambio_hora' },
      partidoId,
    ));
  }

  return NextResponse.json(updatedPartido.data);
}

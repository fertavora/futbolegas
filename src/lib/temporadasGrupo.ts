import 'server-only';
import type { SessionOk } from '@/lib/authSession';
import {
  AVISO_PARTIDO_PENDIENTE,
  hoyLigaISO,
  parseNombreTemporada,
  type TemporadaGrupo,
} from '@/lib/temporadas';

type Cliente = SessionOk['supabase'];

export type ResultadoTemporada =
  | { ok: true; temporada?: TemporadaGrupo }
  | { ok: false; status: number; error: string; codigo?: string };

const COLUMNAS = 'id, nombre, fecha_inicio, fecha_fin';

function comoTemporada(fila: {
  id: number;
  nombre: string;
  fecha_inicio: string;
  fecha_fin: string | null;
}): TemporadaGrupo {
  return {
    id: Number(fila.id),
    nombre: String(fila.nombre),
    fecha_inicio: String(fila.fecha_inicio),
    fecha_fin: fila.fecha_fin == null ? null : String(fila.fecha_fin),
  };
}

export async function listarTemporadasGrupo(
  supabase: Cliente,
  grupoId: number,
): Promise<TemporadaGrupo[]> {
  const { data, error } = await supabase
    .from('temporadas')
    .select(COLUMNAS)
    .eq('grupo_id', grupoId)
    .order('fecha_inicio', { ascending: false });
  if (error || !data) return [];
  return data.map(comoTemporada);
}

export async function temporadaActivaGrupo(
  supabase: Cliente,
  grupoId: number,
): Promise<TemporadaGrupo | null> {
  const { data, error } = await supabase
    .from('temporadas')
    .select(COLUMNAS)
    .eq('grupo_id', grupoId)
    .is('fecha_fin', null)
    .maybeSingle();
  if (error || !data) return null;
  return comoTemporada(data);
}

export async function hayPartidoPendienteTemporada(
  supabase: Cliente,
  grupoId: number,
  temporadaId: number,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('partidos')
    .select('id')
    .eq('grupo_id', grupoId)
    .eq('temporada_id', temporadaId)
    .or('equipo1_goles.is.null,equipo2_goles.is.null')
    .limit(1);
  if (error) return true;
  return (data ?? []).length > 0;
}

async function cerrarFila(
  supabase: Cliente,
  grupoId: number,
  temporadaId: number,
): Promise<ResultadoTemporada> {
  const hoy = hoyLigaISO();
  const { data, error } = await supabase
    .from('temporadas')
    .update({ fecha_fin: hoy })
    .eq('id', temporadaId)
    .eq('grupo_id', grupoId)
    .is('fecha_fin', null)
    .select(COLUMNAS)
    .maybeSingle();
  if (error) return { ok: false, status: 500, error: 'No se pudo cerrar la temporada' };
  if (!data) return { ok: false, status: 409, error: 'Esa temporada ya está cerrada' };
  return { ok: true, temporada: comoTemporada(data) };
}

export async function cerrarTemporadaGrupo(
  supabase: Cliente,
  grupoId: number,
  temporadaId: number,
  confirmar: boolean,
): Promise<ResultadoTemporada> {
  if (!Number.isInteger(temporadaId)) {
    return { ok: false, status: 400, error: 'Temporada no válida' };
  }
  if (!confirmar) {
    return { ok: false, status: 409, error: 'Confirma que quieres cerrar la temporada', codigo: 'confirmar_cierre' };
  }
  const activa = await temporadaActivaGrupo(supabase, grupoId);
  if (!activa || activa.id !== temporadaId) {
    return { ok: false, status: 409, error: 'Solo se puede cerrar la temporada activa' };
  }
  if (await hayPartidoPendienteTemporada(supabase, grupoId, activa.id)) {
    return { ok: false, status: 409, error: AVISO_PARTIDO_PENDIENTE, codigo: 'partido_pendiente' };
  }
  return cerrarFila(supabase, grupoId, temporadaId);
}

export async function abrirTemporadaGrupo(
  supabase: Cliente,
  grupoId: number,
  nombrePedido: unknown,
  confirmarCierre: boolean,
): Promise<ResultadoTemporada> {
  const nombre = parseNombreTemporada(nombrePedido, true);
  if (!nombre) {
    return { ok: false, status: 400, error: 'El nombre de la temporada no es válido' };
  }
  const activa = await temporadaActivaGrupo(supabase, grupoId);
  if (activa) {
    if (await hayPartidoPendienteTemporada(supabase, grupoId, activa.id)) {
      return { ok: false, status: 409, error: AVISO_PARTIDO_PENDIENTE, codigo: 'partido_pendiente' };
    }
    if (!confirmarCierre) {
      return {
        ok: false,
        status: 409,
        error: `Al abrir una temporada nueva se cerrará «${activa.nombre}».`,
        codigo: 'confirmar_cierre_anterior',
      };
    }
    const cierre = await cerrarFila(supabase, grupoId, activa.id);
    if (!cierre.ok) return cierre;
  }

  const { data, error } = await supabase
    .from('temporadas')
    .insert({
      nombre,
      fecha_inicio: hoyLigaISO(),
      fecha_fin: null,
      grupo_id: grupoId,
    })
    .select(COLUMNAS)
    .maybeSingle();
  if (error || !data) {
    return { ok: false, status: 500, error: 'No se pudo abrir la temporada' };
  }
  return { ok: true, temporada: comoTemporada(data) };
}

export async function renombrarTemporadaGrupo(
  supabase: Cliente,
  grupoId: number,
  temporadaId: number,
  nombrePedido: unknown,
): Promise<ResultadoTemporada> {
  if (!Number.isInteger(temporadaId)) {
    return { ok: false, status: 400, error: 'Temporada no válida' };
  }
  const nombre = parseNombreTemporada(nombrePedido, false);
  if (!nombre) {
    return { ok: false, status: 400, error: 'El nombre de la temporada no es válido' };
  }
  const { data, error } = await supabase
    .from('temporadas')
    .update({ nombre })
    .eq('id', temporadaId)
    .eq('grupo_id', grupoId)
    .select(COLUMNAS)
    .maybeSingle();
  if (error) return { ok: false, status: 500, error: 'No se pudo renombrar la temporada' };
  if (!data) return { ok: false, status: 404, error: 'Temporada no encontrada' };
  return { ok: true, temporada: comoTemporada(data) };
}

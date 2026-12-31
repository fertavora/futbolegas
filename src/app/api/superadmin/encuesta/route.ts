import { NextResponse } from 'next/server';
import { requireSuperadmin } from '@/lib/grupoServidor';
import { agregarEncuesta, csvEncuesta, type FilaEncuesta } from '@/lib/encuestaResultados';

export const dynamic = 'force-dynamic';

const PAGINA = 1000;
const COLUMNAS = 'id, created_at, frecuencia, rol, tamano, organizacion, organizacion_otra, util, precio_barato, precio_caro, precio_demasiado_caro, crearia_grupo, crearia_grupo_porque, organizador_pagaria, organizador_pagaria_porque, mejoras, email, consentimiento, consentimiento_at';

type Cliente = Extract<Awaited<ReturnType<typeof requireSuperadmin>>, { ok: true }>['supabase'];

function filtroTras(cursor: { created_at: string; id: string }): string {
  const cuando = `"${cursor.created_at.replace(/"/g, '')}"`;
  const id = `"${cursor.id.replace(/"/g, '')}"`;
  return `created_at.lt.${cuando},and(created_at.eq.${cuando},id.lt.${id})`;
}

async function leerTodas(supabase: Cliente): Promise<{ filas: FilaEncuesta[]; error: boolean }> {
  const filas: FilaEncuesta[] = [];
  let cursor: { created_at: string; id: string } | null = null;
  for (;;) {
    let consulta = supabase
      .from('encuesta_respuestas')
      .select(COLUMNAS)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(PAGINA);
    if (cursor) consulta = consulta.or(filtroTras(cursor));
    const { data, error } = await consulta;
    if (error) return { filas: [], error: true };
    const lote = (data ?? []) as FilaEncuesta[];
    filas.push(...lote);
    if (lote.length < PAGINA) break;
    const ultima = lote[lote.length - 1];
    cursor = { created_at: ultima.created_at, id: ultima.id };
  }
  return { filas, error: false };
}

export async function GET(request: Request) {
  const session = await requireSuperadmin();
  if (!session.ok) return session.response;

  const url = new URL(request.url);
  if (url.searchParams.get('formato') === 'conteo') {
    const { count, error } = await session.supabase
      .from('encuesta_respuestas')
      .select('id', { count: 'exact', head: true });
    if (error) {
      return NextResponse.json({ error: 'No se pudieron cargar las respuestas' }, { status: 500 });
    }
    return NextResponse.json({ total: count ?? 0 });
  }

  const lectura = await leerTodas(session.supabase);
  if (lectura.error) {
    return NextResponse.json({ error: 'No se pudieron cargar las respuestas' }, { status: 500 });
  }

  if (url.searchParams.get('formato') === 'csv') {
    return new NextResponse(csvEncuesta(lectura.filas), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="encuesta-futbolegas.csv"',
      },
    });
  }

  return NextResponse.json({ filas: lectura.filas, resumen: agregarEncuesta(lectura.filas) });
}

import { NextResponse } from 'next/server';
import { requireSuperadmin } from '@/lib/grupoServidor';
import { agregarEncuesta, csvEncuesta, type FilaEncuesta } from '@/lib/encuestaResultados';

export const dynamic = 'force-dynamic';

const PAGINA = 1000;
const COLUMNAS = 'id, created_at, frecuencia, rol, tamano, organizacion, organizacion_otra, util, precio_barato, precio_caro, precio_demasiado_caro, crearia_grupo, crearia_grupo_porque, organizador_pagaria, organizador_pagaria_porque, mejoras, email, consentimiento, consentimiento_at';

async function leerTodas(supabase: {
  from: (tabla: string) => {
    select: (cols: string) => {
      order: (col: string, opts: { ascending: boolean }) => {
        range: (desde: number, hasta: number) => Promise<{ data: FilaEncuesta[] | null; error: { message: string } | null }>;
      };
    };
  };
}): Promise<{ filas: FilaEncuesta[]; error: boolean }> {
  const filas: FilaEncuesta[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await supabase
      .from('encuesta_respuestas')
      .select(COLUMNAS)
      .order('created_at', { ascending: false })
      .range(desde, desde + PAGINA - 1);
    if (error) return { filas: [], error: true };
    const lote = data ?? [];
    filas.push(...lote);
    if (lote.length < PAGINA) break;
  }
  return { filas, error: false };
}

export async function GET(request: Request) {
  const session = await requireSuperadmin();
  if (!session.ok) return session.response;

  const lectura = await leerTodas(session.supabase as never);
  if (lectura.error) {
    return NextResponse.json({ error: 'No se pudieron cargar las respuestas' }, { status: 500 });
  }

  const url = new URL(request.url);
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

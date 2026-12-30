import { NextResponse } from 'next/server';
import { requireSuperadmin } from '@/lib/grupoServidor';
import { agregarEncuesta, csvEncuesta, type FilaEncuesta } from '@/lib/encuestaResultados';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await requireSuperadmin();
  if (!session.ok) return session.response;

  const { data, error } = await session.supabase
    .from('encuesta_respuestas')
    .select('id, created_at, frecuencia, rol, tamano, organizacion, organizacion_otra, util, precio_barato, precio_caro, precio_demasiado_caro, crearia_grupo, crearia_grupo_porque, organizador_pagaria, organizador_pagaria_porque, mejoras, email, consentimiento, consentimiento_at')
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: 'No se pudieron cargar las respuestas' }, { status: 500 });
  }

  const filas = (data ?? []) as FilaEncuesta[];
  const url = new URL(request.url);
  if (url.searchParams.get('formato') === 'csv') {
    return new NextResponse(csvEncuesta(filas), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="encuesta-futbolegas.csv"',
      },
    });
  }

  return NextResponse.json({ filas, resumen: agregarEncuesta(filas) });
}

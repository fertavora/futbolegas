import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminGrupo } from '@/lib/grupoServidor';
import { ERROR_ENLACE_MAPS, urlMapsPermitida } from '@/lib/camposGrupo';
import { completarUbicacionCampo } from '@/lib/resolverMapsUrl';

export const dynamic = 'force-dynamic';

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
  const maps = typeof fila.google_maps_url === 'string' ? fila.google_maps_url.trim() : '';
  if (!maps || !urlMapsPermitida(maps)) {
    return NextResponse.json({ error: ERROR_ENLACE_MAPS }, { status: 400 });
  }

  const ubicacion = await completarUbicacionCampo({
    nombre: 'Vista previa',
    direccion: null,
    lat: null,
    lng: null,
    google_maps_url: maps,
    notas: null,
  });
  if (!ubicacion.ok) {
    return NextResponse.json({ error: ubicacion.error }, { status: 400 });
  }

  return NextResponse.json({
    data: { lat: ubicacion.value.lat, lng: ubicacion.value.lng },
  });
}

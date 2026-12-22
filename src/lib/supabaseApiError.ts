import 'server-only';
import { NextResponse } from 'next/server';
import {
  escrituraSinFilas,
  isSupabaseConnectionError,
  logSupabaseCeroFilas,
  logSupabaseQueryError,
  SupabaseQueryError,
} from '@/lib/supabaseLog';

/** Texto fijo para el navegador. La causa y la URL se quedan en el log. */
export const MENSAJE_ERROR_API = 'No se han podido cargar los datos';

function jsonGenerico(error: unknown): NextResponse {
  return NextResponse.json(
    { error: MENSAJE_ERROR_API },
    { status: isSupabaseConnectionError(error) ? 503 : 500 },
  );
}

export function respuestaErrorSupabase(operacion: string, error: unknown): NextResponse {
  logSupabaseQueryError(operacion, error);
  return jsonGenerico(error);
}

/** No filtramos RLS de «no existe»: las dos llegan como 0 filas. 404, no 403. */
export const MENSAJE_ERROR_GUARDADO = 'No se han podido guardar los datos';

export function respuestaCeroFilas(operacion: string, detalle: string): NextResponse {
  logSupabaseCeroFilas(operacion, detalle);
  return NextResponse.json({ error: MENSAJE_ERROR_GUARDADO }, { status: 404 });
}

export function respuestaSiCeroFilas(
  operacion: string,
  data: unknown,
  detalle: string,
): NextResponse | null {
  if (!escrituraSinFilas(data, null)) return null;
  return respuestaCeroFilas(operacion, detalle);
}

export function respuestaExcepcionSupabase(error: unknown): NextResponse {
  if (!(error instanceof SupabaseQueryError)) {
    logSupabaseQueryError('excepción', error);
  }
  return jsonGenerico(error);
}

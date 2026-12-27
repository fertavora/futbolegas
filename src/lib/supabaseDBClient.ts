import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseServerFetch, temporadaActualIdFromResult } from "@/lib/supabaseLog";
import { getSupabaseAnonKey, getSupabaseServerUrl } from "@/lib/supabaseServerUrl";

// Cliente anónimo, sin la sesión de quien llama. Solo lecturas públicas.
// Las escrituras van con la sesión (requireAdmin / requireUser) para que
// RLS distinga admin, jugador y anon. Este módulo solo lo importan Route
// Handlers. En el servidor usa la URL interna cuando existe.
const supabaseUrl: string = getSupabaseServerUrl();
const supabaseKey: string = getSupabaseAnonKey();
const supabase = createClient(supabaseUrl, supabaseKey, {
  global: { fetch: supabaseServerFetch },
});

export const getTemporadaActualId = async (): Promise<number | null> => {
  const temporadaActualData = await supabase
    .from('temporadas')
    .select('id')
    .is('fecha_fin', null);

  return temporadaActualIdFromResult(temporadaActualData.data, temporadaActualData.error);
}

export default supabase;

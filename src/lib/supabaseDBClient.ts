import "server-only";
import { createClient } from "@supabase/supabase-js";
import dayjs from "@/lib/dayjsConfig";
import { LEAGUE_TIMEZONE } from "@/lib/dateUtils";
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
  // Today's date in the league's timezone, not the host process's own (e.g. UTC
  // on Vercel) — otherwise the season boundary can flip a day early/late.
  const todayISO: string = dayjs().tz(LEAGUE_TIMEZONE).format('YYYY-MM-DD');

  const temporadaActualData = await supabase
    .from('temporadas')
    .select('id')
    .lte('fecha_inicio', todayISO)
    .gte('fecha_fin', todayISO);

  return temporadaActualIdFromResult(temporadaActualData.data, temporadaActualData.error);
}

export default supabase;

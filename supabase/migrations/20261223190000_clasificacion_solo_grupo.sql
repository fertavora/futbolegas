-- La clasificación solo suma alineaciones de partidos de esa temporada y de ese grupo.
-- Timestamp posterior a 20261223180000.
-- Local y CI aplican este archivo con `supabase db reset` o `migration up`.
-- No enlaza ni empuja a un proyecto remoto. No borra filas.

CREATE OR REPLACE FUNCTION public.clasificacion(temp_id INTEGER)
RETURNS TABLE (
  id BIGINT,
  nombre VARCHAR,
  dorsal BIGINT,
  puntos BIGINT,
  jugados BIGINT,
  ganados BIGINT,
  empatados BIGINT,
  perdidos BIGINT,
  sancionados BIGINT,
  avatar_image VARCHAR
) AS $$
DECLARE
  v_grupo bigint;
BEGIN
  SELECT t.grupo_id INTO v_grupo
  FROM public.temporadas t
  WHERE t.id = temp_id;

  IF v_grupo IS NULL THEN
    RETURN;
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.es_miembro_grupo(v_grupo) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    j.id::bigint,
    j.nombre::varchar,
    COALESCE(gm.dorsal, j.dorsal)::bigint,
    COALESCE(SUM(a.puntos), 0)::bigint as puntos,
    COUNT(DISTINCT CASE
      WHEN a.equipo_id IS NOT NULL THEN a.partido_id
    END)::bigint as jugados,
    COUNT(DISTINCT CASE
      WHEN a.equipo_id IS NOT NULL AND (
           (a.equipo_id = p.equipo1_id AND p.equipo1_goles > p.equipo2_goles) OR
           (a.equipo_id = p.equipo2_id AND p.equipo2_goles > p.equipo1_goles))
      THEN a.partido_id
    END)::bigint as ganados,
    COUNT(DISTINCT CASE
      WHEN a.equipo_id IS NOT NULL AND p.equipo1_goles = p.equipo2_goles
      THEN a.partido_id
    END)::bigint as empatados,
    COUNT(DISTINCT CASE
      WHEN a.equipo_id IS NOT NULL AND (
           (a.equipo_id = p.equipo1_id AND p.equipo1_goles < p.equipo2_goles) OR
           (a.equipo_id = p.equipo2_id AND p.equipo2_goles < p.equipo1_goles))
      THEN a.partido_id
    END)::bigint as perdidos,
    0::bigint as sancionados,
    j.avatar_image::varchar
  FROM public.grupo_miembros gm
  JOIN public.jugadores j ON j.id = gm.jugador_id
  LEFT JOIN public.partidos p
    ON p.temporada_id = temp_id
   AND p.grupo_id = v_grupo
  LEFT JOIN public.alineaciones a
    ON a.partido_id = p.id
   AND a.jugador_id = j.id
  WHERE gm.grupo_id = v_grupo
    AND gm.activo
  GROUP BY j.id, j.nombre, gm.dorsal, j.dorsal, j.avatar_image
  ORDER BY puntos DESC, jugados DESC, j.nombre ASC;
END;
$$ LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public;

REVOKE ALL ON FUNCTION public.clasificacion(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clasificacion(INTEGER) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

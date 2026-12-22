-- Create clasificacion RPC function
CREATE OR REPLACE FUNCTION clasificacion(temp_id INTEGER)
RETURNS TABLE (
  id INTEGER,
  nombre VARCHAR,
  dorsal INTEGER,
  puntos BIGINT,
  jugados BIGINT,
  ganados BIGINT,
  empatados BIGINT,
  perdidos BIGINT,
  sancionados BIGINT
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    j.id,
    j.nombre,
    j.dorsal,
    COALESCE(SUM(a.puntos), 0) as puntos,
    COUNT(DISTINCT a.partido_id) as jugados,
    COUNT(DISTINCT CASE
      WHEN (a.equipo_id = p.equipo1_id AND p.equipo1_goles > p.equipo2_goles) OR
           (a.equipo_id = p.equipo2_id AND p.equipo2_goles > p.equipo1_goles)
      THEN a.partido_id
    END) as ganados,
    COUNT(DISTINCT CASE
      WHEN p.equipo1_goles = p.equipo2_goles
      THEN a.partido_id
    END) as empatados,
    COUNT(DISTINCT CASE
      WHEN (a.equipo_id = p.equipo1_id AND p.equipo1_goles < p.equipo2_goles) OR
           (a.equipo_id = p.equipo2_id AND p.equipo2_goles < p.equipo1_goles)
      THEN a.partido_id
    END) as perdidos,
    0::BIGINT as sancionados
  FROM jugadores j
  LEFT JOIN alineaciones a ON j.id = a.jugador_id
  LEFT JOIN partidos p ON a.partido_id = p.id
  WHERE p.temporada_id = temp_id OR p.temporada_id IS NULL
  GROUP BY j.id, j.nombre, j.dorsal
  ORDER BY puntos DESC, jugados DESC, j.nombre ASC;
END;
$$ LANGUAGE plpgsql;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION clasificacion(INTEGER) TO anon, authenticated;

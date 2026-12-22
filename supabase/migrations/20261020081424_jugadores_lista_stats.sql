-- Lista de jugadores con totales de temporadas y partidos jugados
CREATE OR REPLACE FUNCTION jugadores_lista()
RETURNS TABLE (
  id INTEGER,
  nombre VARCHAR,
  dorsal INTEGER,
  temporadas BIGINT,
  total_jugados BIGINT
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    j.id,
    j.nombre,
    j.dorsal,
    COUNT(DISTINCT p.temporada_id) AS temporadas,
    COUNT(DISTINCT a.partido_id) AS total_jugados
  FROM jugadores j
  LEFT JOIN alineaciones a ON j.id = a.jugador_id
  LEFT JOIN partidos p ON a.partido_id = p.id
  GROUP BY j.id, j.nombre, j.dorsal
  ORDER BY total_jugados DESC, j.nombre ASC;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION jugadores_lista() TO anon, authenticated;

-- clasificacion de 20261112081500 declara id/dorsal integer y nombre/avatar_image
-- varchar sin longitud. RETURN QUERY exige el tipo exacto.
--
-- En el esquema local id y dorsal son integer y nombre es varchar(255): esa
-- función arranca. En QA (y el dump del que sale) id y dorsal son bigint y
-- nombre es text. Ahí falla en la primera columna:
--   Returned type bigint does not match expected type integer in column 1.
-- La app solo ve "structure of query does not match function result type" y
-- /api/clasificacion responde 500. Inicio y /clasificacion no renderizan.
--
-- varchar sin longitud sí acepta varchar(255). Castear solo nombre, puntos y
-- avatar_image deja el id en integer y QA sigue en 500.
--
-- Un apuntado con equipo_id null todavía no tiene lado: no suma jugados,
-- ganados, empatados ni perdidos.
--
-- Producción no aplica migraciones sola. En QA el deploy de develop corre este
-- archivo dentro de una transacción si la versión no está en schema_migrations.
-- El runner local ya envuelve cada migración en una transacción, así que este
-- archivo no abre la suya. No vuelve a añadir la columna avatar_image.

DROP FUNCTION IF EXISTS clasificacion(INTEGER);

CREATE FUNCTION clasificacion(temp_id INTEGER)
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
BEGIN
  RETURN QUERY
  SELECT
    j.id::bigint,
    j.nombre::varchar,
    j.dorsal::bigint,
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
  FROM jugadores j
  LEFT JOIN alineaciones a ON j.id = a.jugador_id
  LEFT JOIN partidos p ON a.partido_id = p.id
  WHERE p.temporada_id = temp_id OR p.temporada_id IS NULL
  GROUP BY j.id, j.nombre, j.dorsal, j.avatar_image
  ORDER BY puntos DESC, jugados DESC, j.nombre ASC;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION clasificacion(INTEGER) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

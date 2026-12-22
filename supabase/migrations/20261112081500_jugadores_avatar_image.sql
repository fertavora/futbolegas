-- Foto del jugador. Se guarda solo el nombre de archivo:
--   {id}.png                 si existe public/jugadores/{id}.png
--   litoral-beach-logo.png   si no hay foto (también es el DEFAULT de un alta nueva)
-- La UI resuelve ese nombre a /jugadores/{archivo} o a /litoral-beach-logo.png.
--
-- Producción no la aplica sola: hay que correrla a mano si no se reconstruye desde las migraciones.
-- En QA la aplica el deploy de develop si esta versión no está en schema_migrations.
ALTER TABLE jugadores
  ADD COLUMN avatar_image VARCHAR(255) NOT NULL DEFAULT 'litoral-beach-logo.png';

-- Backfill según los PNG de public/jugadores/ al crear esta migración.
-- Solo cuenta {id}.png. No hay 25.png, y 2_.png no es la foto del id 2.
-- Cualquier otro id (por ejemplo 78) conserva el logo.
UPDATE jugadores
SET avatar_image = id::text || '.png'
WHERE id IN (
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
  11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
  21, 22, 23, 24,
  26, 27, 28, 29, 30,
  31, 32, 33, 34, 35, 36, 37, 38, 39, 40,
  41, 42, 43, 44, 45, 46, 47, 48, 49, 50,
  51, 52, 53, 54, 55, 56, 57, 58, 59
);

-- La clasificación alimenta los avatares de inicio y de /clasificacion.
-- CREATE OR REPLACE no puede cambiar el tipo de retorno, así que se recrea.
DROP FUNCTION IF EXISTS clasificacion(INTEGER);

CREATE FUNCTION clasificacion(temp_id INTEGER)
RETURNS TABLE (
  id INTEGER,
  nombre VARCHAR,
  dorsal INTEGER,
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
    0::BIGINT as sancionados,
    j.avatar_image
  FROM jugadores j
  LEFT JOIN alineaciones a ON j.id = a.jugador_id
  LEFT JOIN partidos p ON a.partido_id = p.id
  WHERE p.temporada_id = temp_id OR p.temporada_id IS NULL
  GROUP BY j.id, j.nombre, j.dorsal, j.avatar_image
  ORDER BY puntos DESC, jugados DESC, j.nombre ASC;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION clasificacion(INTEGER) TO anon, authenticated;

-- Clear existing data (for idempotent seeding)
TRUNCATE TABLE alineaciones, partidos, jugadores, equipos, temporadas RESTART IDENTITY CASCADE;

-- Insert temporadas
-- Temporada 2 spans CURRENT_DATE dynamically (+/- 1 year) so getTemporadaActualId()
-- always resolves to a real row regardless of when this seed runs — a hardcoded
-- literal range goes stale the moment "today" moves past fecha_fin.
-- 23/24: misma ventana septiembre-junio que 2024/2025, un año antes.
-- El TRUNCATE de arriba borra la fila que crea la migración. No tiene partidos.
INSERT INTO temporadas (nombre, fecha_inicio, fecha_fin) VALUES
  ('Temporada 24/25', '2024-09-01', '2025-06-30'),
  ('Temporada Actual', (CURRENT_DATE - INTERVAL '1 year')::date, (CURRENT_DATE + INTERVAL '1 year')::date),
  ('Temporada23/24', '2023-09-01', '2024-06-30');

-- Insert equipos
-- Los ids coinciden con producción: 1 Blanco, 2 Naranja, 3 Rosa y 4 Amarillo.
-- El alta de un partido usa los ids 3 y 4. 1 y 2 no tienen PNG.
INSERT INTO equipos (nombre, color, camiseta) VALUES
  ('Blanco', '#FFFFFF', NULL),
  ('Naranja', '#F97316', NULL),
  ('Rosa', '#cc379b', '/rosa.png'),
  ('Amarillo', '#b2cf01', '/amarillo.png');

-- Insert jugadores (20 players for 8v8 matches with rotation)
-- avatar_image es el archivo en public/jugadores/{id}.png. Los ids 1-20 tienen foto.
-- Todos llevan posición principal y nivel: el armado automático los necesita.
-- Los dos primeros conservan defensa/federado y delantero/paquete: el script de
-- test les vincula la cuenta por orden de id. Los dorsales 3 y 19 equilibran
-- defensa/paquete y mediocampista/leyenda con el resto de la plantilla.
INSERT INTO jugadores (nombre, dorsal, avatar_image, posicion_principal, posicion_alternativa, nivel) VALUES
  ('Juan Pérez', 1, '1.png', 'defensa', NULL, 'federado'),
  ('Carlos García', 2, '2.png', 'delantero', 'mediocampista', 'paquete'),
  ('Luis Rodríguez', 3, '3.png', 'defensa', NULL, 'paquete'),
  ('Miguel Martínez', 4, '4.png', 'defensa', NULL, 'leyenda'),
  ('Pedro López', 5, '5.png', 'mediocampista', 'delantero', 'federado'),
  ('Antonio González', 6, '6.png', 'delantero', NULL, 'paquete'),
  ('José Hernández', 7, '7.png', 'defensa', 'mediocampista', 'federado'),
  ('Francisco Díaz', 8, '8.png', 'mediocampista', NULL, 'leyenda'),
  ('Manuel Torres', 9, '9.png', 'delantero', NULL, 'federado'),
  ('Javier Sánchez', 10, '10.png', 'defensa', NULL, 'paquete'),
  ('Raúl Ramírez', 11, '11.png', 'mediocampista', 'defensa', 'federado'),
  ('Fernando Flores', 12, '12.png', 'delantero', NULL, 'leyenda'),
  ('Diego Morales', 13, '13.png', 'defensa', NULL, 'federado'),
  ('Sergio Ruiz', 14, '14.png', 'mediocampista', NULL, 'paquete'),
  ('Pablo Jiménez', 15, '15.png', 'delantero', 'mediocampista', 'federado'),
  ('Andrés Castro', 16, '16.png', 'defensa', NULL, 'leyenda'),
  ('Ricardo Ortega', 17, '17.png', 'mediocampista', NULL, 'federado'),
  ('Alejandro Muñoz', 18, '18.png', 'delantero', NULL, 'paquete'),
  ('Daniel Romero', 19, '19.png', 'mediocampista', NULL, 'leyenda'),
  ('Roberto Vargas', 20, '20.png', 'mediocampista', 'delantero', 'leyenda');

-- Insert partidos (5 matches in current temporada - mix of results)
-- Dated relative to CURRENT_DATE (all in the past) so "Último Partido" always
-- has data to show, independent of when this seed runs.
-- Match 1: Rosa wins (5-3)
-- Match 2: Draw (4-4)
-- Match 3: Rosa wins (6-2)
-- Match 4: Amarillo wins (3-5)
-- Match 5: Rosa wins (7-4)
INSERT INTO partidos (fecha, temporada_id, equipo1_id, equipo2_id, equipo1_goles, equipo2_goles) VALUES
  (CURRENT_DATE - INTERVAL '105 days', 2, 3, 4, 5, 3),
  (CURRENT_DATE - INTERVAL '84 days', 2, 3, 4, 4, 4),
  (CURRENT_DATE - INTERVAL '69 days', 2, 3, 4, 6, 2),
  (CURRENT_DATE - INTERVAL '49 days', 2, 3, 4, 3, 5),
  (CURRENT_DATE - INTERVAL '31 days', 2, 3, 4, 7, 4);

-- =============================================
-- Match 1: Rosa 5 - 3 Amarillo
-- =============================================
-- Rosa (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (1, 1, 3, 12),   -- Juan Pérez
  (1, 2, 3, 10),   -- Carlos García
  (1, 3, 3, 9),    -- Luis Rodríguez
  (1, 4, 3, 11),   -- Miguel Martínez
  (1, 5, 3, 8),    -- Pedro López
  (1, 11, 3, 10),  -- Raúl Ramírez
  (1, 13, 3, 7),   -- Diego Morales
  (1, 15, 3, 9);   -- Pablo Jiménez

-- Amarillo (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (1, 6, 4, 7),    -- Antonio González
  (1, 7, 4, 6),    -- José Hernández
  (1, 8, 4, 8),    -- Francisco Díaz
  (1, 9, 4, 5),    -- Manuel Torres
  (1, 10, 4, 7),   -- Javier Sánchez
  (1, 12, 4, 6),   -- Fernando Flores
  (1, 14, 4, 5),   -- Sergio Ruiz
  (1, 16, 4, 4);   -- Andrés Castro

-- =============================================
-- Match 2: Rosa 4 - 4 Amarillo (Draw)
-- =============================================
-- Rosa (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (2, 1, 3, 9),    -- Juan Pérez
  (2, 2, 3, 8),    -- Carlos García
  (2, 3, 3, 7),    -- Luis Rodríguez
  (2, 5, 3, 8),    -- Pedro López
  (2, 11, 3, 9),   -- Raúl Ramírez
  (2, 13, 3, 6),   -- Diego Morales
  (2, 17, 3, 7),   -- Ricardo Ortega
  (2, 19, 3, 8);   -- Daniel Romero

-- Amarillo (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (2, 6, 4, 8),    -- Antonio González
  (2, 7, 4, 7),    -- José Hernández
  (2, 8, 4, 9),    -- Francisco Díaz
  (2, 9, 4, 7),    -- Manuel Torres
  (2, 10, 4, 8),   -- Javier Sánchez
  (2, 12, 4, 6),   -- Fernando Flores
  (2, 14, 4, 8),   -- Sergio Ruiz
  (2, 18, 4, 7);   -- Alejandro Muñoz

-- =============================================
-- Match 3: Rosa 6 - 2 Amarillo
-- =============================================
-- Rosa (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (3, 1, 3, 14),   -- Juan Pérez
  (3, 2, 3, 12),   -- Carlos García
  (3, 4, 3, 13),   -- Miguel Martínez
  (3, 5, 3, 11),   -- Pedro López
  (3, 11, 3, 12),  -- Raúl Ramírez
  (3, 15, 3, 10),  -- Pablo Jiménez
  (3, 17, 3, 9),   -- Ricardo Ortega
  (3, 19, 3, 11);  -- Daniel Romero

-- Amarillo (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (3, 6, 4, 5),    -- Antonio González
  (3, 7, 4, 4),    -- José Hernández
  (3, 8, 4, 6),    -- Francisco Díaz
  (3, 9, 4, 5),    -- Manuel Torres
  (3, 10, 4, 7),   -- Javier Sánchez
  (3, 12, 4, 4),   -- Fernando Flores
  (3, 16, 4, 5),   -- Andrés Castro
  (3, 20, 4, 6);   -- Roberto Vargas

-- =============================================
-- Match 4: Rosa 3 - 5 Amarillo (Amarillo wins)
-- =============================================
-- Rosa (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (4, 1, 3, 6),    -- Juan Pérez
  (4, 3, 3, 5),    -- Luis Rodríguez
  (4, 4, 3, 7),    -- Miguel Martínez
  (4, 5, 3, 5),    -- Pedro López
  (4, 13, 3, 6),   -- Diego Morales
  (4, 15, 3, 4),   -- Pablo Jiménez
  (4, 17, 3, 5),   -- Ricardo Ortega
  (4, 19, 3, 6);   -- Daniel Romero

-- Amarillo (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (4, 6, 4, 11),   -- Antonio González
  (4, 7, 4, 10),   -- José Hernández
  (4, 8, 4, 12),   -- Francisco Díaz
  (4, 9, 4, 9),    -- Manuel Torres
  (4, 10, 4, 11),  -- Javier Sánchez
  (4, 12, 4, 10),  -- Fernando Flores
  (4, 14, 4, 9),   -- Sergio Ruiz
  (4, 18, 4, 8);   -- Alejandro Muñoz

-- =============================================
-- Match 5: Rosa 7 - 4 Amarillo
-- =============================================
-- Rosa (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (5, 1, 3, 15),   -- Juan Pérez
  (5, 2, 3, 13),   -- Carlos García
  (5, 3, 3, 11),   -- Luis Rodríguez
  (5, 4, 3, 14),   -- Miguel Martínez
  (5, 5, 3, 12),   -- Pedro López
  (5, 11, 3, 13),  -- Raúl Ramírez
  (5, 13, 3, 10),  -- Diego Morales
  (5, 15, 3, 11);  -- Pablo Jiménez

-- Amarillo (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (5, 6, 4, 8),    -- Antonio González
  (5, 7, 4, 7),    -- José Hernández
  (5, 8, 4, 9),    -- Francisco Díaz
  (5, 9, 4, 6),    -- Manuel Torres
  (5, 10, 4, 8),   -- Javier Sánchez
  (5, 12, 4, 7),   -- Fernando Flores
  (5, 16, 4, 6),   -- Andrés Castro
  (5, 20, 4, 5);   -- Roberto Vargas

-- =============================================
-- Temporada 2024/2025 (temporada_id = 1) - Example data
-- =============================================
INSERT INTO partidos (fecha, temporada_id, equipo1_id, equipo2_id, equipo1_goles, equipo2_goles) VALUES
  ('2024-10-05', 1, 3, 4, 4, 2),
  ('2024-11-02', 1, 3, 4, 3, 5),
  ('2024-11-20', 1, 3, 4, 4, 4),
  ('2024-12-07', 1, 3, 4, 6, 3),
  ('2025-01-15', 1, 3, 4, 3, 5);

-- =============================================
-- Match (2024-10-05): Rosa 4 - 2 Amarillo
-- Subquery avoids hardcoded partido_id; robust to seed reordering.
-- =============================================
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos)
SELECT p.id, v.jugador_id, v.equipo_id, v.puntos
FROM (VALUES
  (1::int, 3::int, 10::int),  -- Juan Pérez
  (2,      3,       9),        -- Carlos García
  (3,      3,       8),        -- Luis Rodríguez
  (4,      3,      11),        -- Miguel Martínez
  (5,      3,       7),        -- Pedro López
  (11,     3,       8),        -- Raúl Ramírez
  (13,     3,       6),        -- Diego Morales
  (15,     3,       9),        -- Pablo Jiménez
  (6,      4,       5),        -- Antonio González
  (7,      4,       4),        -- José Hernández
  (8,      4,       6),        -- Francisco Díaz
  (9,      4,       4),        -- Manuel Torres
  (10,     4,       6),        -- Javier Sánchez
  (12,     4,       5),        -- Fernando Flores
  (14,     4,       4),        -- Sergio Ruiz
  (16,     4,       3)         -- Andrés Castro
) AS v(jugador_id, equipo_id, puntos)
CROSS JOIN (SELECT id FROM partidos WHERE fecha = '2024-10-05' AND temporada_id = 1) AS p;

-- =============================================
-- Match (2024-11-02): Rosa 3 - 5 Amarillo
-- =============================================
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos)
SELECT p.id, v.jugador_id, v.equipo_id, v.puntos
FROM (VALUES
  (1::int, 3::int,  6::int),   -- Juan Pérez
  (3,      3,        5),        -- Luis Rodríguez
  (4,      3,        7),        -- Miguel Martínez
  (5,      3,        5),        -- Pedro López
  (13,     3,        5),        -- Diego Morales
  (15,     3,        4),        -- Pablo Jiménez
  (17,     3,        5),        -- Ricardo Ortega
  (19,     3,        6),        -- Daniel Romero
  (6,      4,       10),        -- Antonio González
  (7,      4,        9),        -- José Hernández
  (8,      4,       11),        -- Francisco Díaz
  (9,      4,        8),        -- Manuel Torres
  (10,     4,       10),        -- Javier Sánchez
  (12,     4,        9),        -- Fernando Flores
  (14,     4,        8),        -- Sergio Ruiz
  (18,     4,        7)         -- Alejandro Muñoz
) AS v(jugador_id, equipo_id, puntos)
CROSS JOIN (SELECT id FROM partidos WHERE fecha = '2024-11-02' AND temporada_id = 1) AS p;

-- =============================================
-- Match (2024-11-20): Rosa 4 - 4 Amarillo (Draw)
-- =============================================
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos)
SELECT p.id, v.jugador_id, v.equipo_id, v.puntos
FROM (VALUES
  (1::int, 3::int,  8::int),   -- Juan Pérez
  (2,      3,        7),        -- Carlos García
  (4,      3,        9),        -- Miguel Martínez
  (5,      3,        7),        -- Pedro López
  (11,     3,        8),        -- Raúl Ramírez
  (15,     3,        6),        -- Pablo Jiménez
  (17,     3,        7),        -- Ricardo Ortega
  (19,     3,        8),        -- Daniel Romero
  (6,      4,        7),        -- Antonio González
  (7,      4,        6),        -- José Hernández
  (8,      4,        8),        -- Francisco Díaz
  (9,      4,        7),        -- Manuel Torres
  (10,     4,        8),        -- Javier Sánchez
  (12,     4,        6),        -- Fernando Flores
  (16,     4,        7),        -- Andrés Castro
  (20,     4,        7)         -- Roberto Vargas
) AS v(jugador_id, equipo_id, puntos)
CROSS JOIN (SELECT id FROM partidos WHERE fecha = '2024-11-20' AND temporada_id = 1) AS p;

-- =============================================
-- Match (2024-12-07): Rosa 6 - 3 Amarillo
-- =============================================
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos)
SELECT p.id, v.jugador_id, v.equipo_id, v.puntos
FROM (VALUES
  (1::int, 3::int, 13::int),   -- Juan Pérez
  (2,      3,      11),         -- Carlos García
  (3,      3,      12),         -- Luis Rodríguez
  (4,      3,      14),         -- Miguel Martínez
  (5,      3,      10),         -- Pedro López
  (11,     3,      11),         -- Raúl Ramírez
  (13,     3,       9),         -- Diego Morales
  (15,     3,      10),         -- Pablo Jiménez
  (6,      4,       6),         -- Antonio González
  (7,      4,       5),         -- José Hernández
  (8,      4,       7),         -- Francisco Díaz
  (9,      4,       6),         -- Manuel Torres
  (10,     4,       7),         -- Javier Sánchez
  (12,     4,       5),         -- Fernando Flores
  (14,     4,       6),         -- Sergio Ruiz
  (18,     4,       5)          -- Alejandro Muñoz
) AS v(jugador_id, equipo_id, puntos)
CROSS JOIN (SELECT id FROM partidos WHERE fecha = '2024-12-07' AND temporada_id = 1) AS p;

-- =============================================
-- Match (2025-01-15): Rosa 3 - 5 Amarillo
-- =============================================
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos)
SELECT p.id, v.jugador_id, v.equipo_id, v.puntos
FROM (VALUES
  (1::int, 3::int,  6::int),   -- Juan Pérez
  (2,      3,        5),        -- Carlos García
  (3,      3,        5),        -- Luis Rodríguez
  (4,      3,        7),        -- Miguel Martínez
  (13,     3,        5),        -- Diego Morales
  (15,     3,        4),        -- Pablo Jiménez
  (17,     3,        5),        -- Ricardo Ortega
  (19,     3,        6),        -- Daniel Romero
  (6,      4,       11),        -- Antonio González
  (7,      4,       10),        -- José Hernández
  (8,      4,       12),        -- Francisco Díaz
  (9,      4,        9),        -- Manuel Torres
  (10,     4,       11),        -- Javier Sánchez
  (12,     4,        9),        -- Fernando Flores
  (16,     4,        8),        -- Andrés Castro
  (20,     4,        7)         -- Roberto Vargas
) AS v(jugador_id, equipo_id, puntos)
CROSS JOIN (SELECT id FROM partidos WHERE fecha = '2025-01-15' AND temporada_id = 1) AS p;

-- El alta del usuario de pruebas la hace scripts/setup-test-env.sh después
-- del reset (GoTrue no acepta una fila a medias en auth.users). Aquí solo se
-- asegura el rol si esa fila ya existe. Sin contraseña ni hash.
UPDATE auth.users
SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
WHERE email = 'admin@litoralbeach.com';

-- El TRUNCATE de arriba borra los campeones que calculó la migración.
-- Misma función: primer puesto de cada temporada cerrada con partidos.
SELECT public.insertar_campeones_temporadas_cerradas();

-- Campeón de prueba de la 23/24: un jugador cualquiera del seed (el de menor id).
INSERT INTO campeones_historicos (temporada_id, jugador_id)
SELECT t.id, j.id
FROM temporadas t
CROSS JOIN LATERAL (
  SELECT id FROM jugadores ORDER BY id LIMIT 1
) AS j
WHERE t.nombre = '23/24'
ON CONFLICT DO NOTHING;

-- Verify data
SELECT 'Temporadas:', COUNT(*) FROM temporadas;
SELECT 'Equipos:', COUNT(*) FROM equipos;
SELECT 'Jugadores:', COUNT(*) FROM jugadores;
SELECT 'Partidos:', COUNT(*) FROM partidos;
SELECT 'Alineaciones:', COUNT(*) FROM alineaciones;

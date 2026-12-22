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
-- Nombres y fotos: randomuser.me nat=es seed=futbolegas. Los retratos están en public/jugadores/{id}.png.
-- avatar_image es el archivo en public/jugadores/{id}.png. Los ids 1-20 tienen foto.
-- Todos llevan posición principal y nivel: el armado automático los necesita.
-- Los dos primeros conservan defensa/federado y delantero/paquete: las cuentas
-- de prueba jugador1@ y jugador2@ quedan vinculadas a esos ids. Los dorsales 3
-- y 19 equilibran defensa/paquete y mediocampista/leyenda con el resto.
INSERT INTO jugadores (nombre, dorsal, avatar_image, posicion_principal, posicion_alternativa, nivel) VALUES
  ('Pedro Gallego', 1, '1.png', 'defensa', NULL, 'federado'),
  ('Angela Pascual', 2, '2.png', 'delantero', 'mediocampista', 'paquete'),
  ('Inmaculada Marín', 3, '3.png', 'defensa', NULL, 'paquete'),
  ('Gonzalo Rojas', 4, '4.png', 'defensa', NULL, 'leyenda'),
  ('Jordi Nieto', 5, '5.png', 'mediocampista', 'delantero', 'federado'),
  ('Sonia Sánchez', 6, '6.png', 'delantero', NULL, 'paquete'),
  ('Juana Hidalgo', 7, '7.png', 'defensa', 'mediocampista', 'federado'),
  ('Joan Pascual', 8, '8.png', 'mediocampista', NULL, 'leyenda'),
  ('Álvaro Guerrero', 9, '9.png', 'delantero', NULL, 'federado'),
  ('Rafael Cano', 10, '10.png', 'defensa', NULL, 'paquete'),
  ('Lidia Prieto', 11, '11.png', 'mediocampista', 'defensa', 'federado'),
  ('Concepción León', 12, '12.png', 'delantero', NULL, 'leyenda'),
  ('Andrés López', 13, '13.png', 'defensa', NULL, 'federado'),
  ('Marta Montero', 14, '14.png', 'mediocampista', NULL, 'paquete'),
  ('Mercedes Vargas', 15, '15.png', 'delantero', 'mediocampista', 'federado'),
  ('Olga Santana', 16, '16.png', 'defensa', NULL, 'leyenda'),
  ('Patricia Suarez', 17, '17.png', 'mediocampista', NULL, 'federado'),
  ('Consuelo Crespo', 18, '18.png', 'delantero', NULL, 'paquete'),
  ('Eva León', 19, '19.png', 'mediocampista', NULL, 'leyenda'),
  ('Jesus Torres', 20, '20.png', 'mediocampista', 'delantero', 'leyenda');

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
  (1, 1, 3, 12),   -- Pedro Gallego
  (1, 2, 3, 10),   -- Angela Pascual
  (1, 3, 3, 9),    -- Inmaculada Marín
  (1, 4, 3, 11),   -- Gonzalo Rojas
  (1, 5, 3, 8),    -- Jordi Nieto
  (1, 11, 3, 10),  -- Lidia Prieto
  (1, 13, 3, 7),   -- Andrés López
  (1, 15, 3, 9);   -- Mercedes Vargas

-- Amarillo (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (1, 6, 4, 7),    -- Sonia Sánchez
  (1, 7, 4, 6),    -- Juana Hidalgo
  (1, 8, 4, 8),    -- Joan Pascual
  (1, 9, 4, 5),    -- Álvaro Guerrero
  (1, 10, 4, 7),   -- Rafael Cano
  (1, 12, 4, 6),   -- Concepción León
  (1, 14, 4, 5),   -- Marta Montero
  (1, 16, 4, 4);   -- Olga Santana

-- =============================================
-- Match 2: Rosa 4 - 4 Amarillo (Draw)
-- =============================================
-- Rosa (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (2, 1, 3, 9),    -- Pedro Gallego
  (2, 2, 3, 8),    -- Angela Pascual
  (2, 3, 3, 7),    -- Inmaculada Marín
  (2, 5, 3, 8),    -- Jordi Nieto
  (2, 11, 3, 9),   -- Lidia Prieto
  (2, 13, 3, 6),   -- Andrés López
  (2, 17, 3, 7),   -- Patricia Suarez
  (2, 19, 3, 8);   -- Eva León

-- Amarillo (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (2, 6, 4, 8),    -- Sonia Sánchez
  (2, 7, 4, 7),    -- Juana Hidalgo
  (2, 8, 4, 9),    -- Joan Pascual
  (2, 9, 4, 7),    -- Álvaro Guerrero
  (2, 10, 4, 8),   -- Rafael Cano
  (2, 12, 4, 6),   -- Concepción León
  (2, 14, 4, 8),   -- Marta Montero
  (2, 18, 4, 7);   -- Consuelo Crespo

-- =============================================
-- Match 3: Rosa 6 - 2 Amarillo
-- =============================================
-- Rosa (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (3, 1, 3, 14),   -- Pedro Gallego
  (3, 2, 3, 12),   -- Angela Pascual
  (3, 4, 3, 13),   -- Gonzalo Rojas
  (3, 5, 3, 11),   -- Jordi Nieto
  (3, 11, 3, 12),  -- Lidia Prieto
  (3, 15, 3, 10),  -- Mercedes Vargas
  (3, 17, 3, 9),   -- Patricia Suarez
  (3, 19, 3, 11);  -- Eva León

-- Amarillo (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (3, 6, 4, 5),    -- Sonia Sánchez
  (3, 7, 4, 4),    -- Juana Hidalgo
  (3, 8, 4, 6),    -- Joan Pascual
  (3, 9, 4, 5),    -- Álvaro Guerrero
  (3, 10, 4, 7),   -- Rafael Cano
  (3, 12, 4, 4),   -- Concepción León
  (3, 16, 4, 5),   -- Olga Santana
  (3, 20, 4, 6);   -- Jesus Torres

-- =============================================
-- Match 4: Rosa 3 - 5 Amarillo (Amarillo wins)
-- =============================================
-- Rosa (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (4, 1, 3, 6),    -- Pedro Gallego
  (4, 3, 3, 5),    -- Inmaculada Marín
  (4, 4, 3, 7),    -- Gonzalo Rojas
  (4, 5, 3, 5),    -- Jordi Nieto
  (4, 13, 3, 6),   -- Andrés López
  (4, 15, 3, 4),   -- Mercedes Vargas
  (4, 17, 3, 5),   -- Patricia Suarez
  (4, 19, 3, 6);   -- Eva León

-- Amarillo (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (4, 6, 4, 11),   -- Sonia Sánchez
  (4, 7, 4, 10),   -- Juana Hidalgo
  (4, 8, 4, 12),   -- Joan Pascual
  (4, 9, 4, 9),    -- Álvaro Guerrero
  (4, 10, 4, 11),  -- Rafael Cano
  (4, 12, 4, 10),  -- Concepción León
  (4, 14, 4, 9),   -- Marta Montero
  (4, 18, 4, 8);   -- Consuelo Crespo

-- =============================================
-- Match 5: Rosa 7 - 4 Amarillo
-- =============================================
-- Rosa (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (5, 1, 3, 15),   -- Pedro Gallego
  (5, 2, 3, 13),   -- Angela Pascual
  (5, 3, 3, 11),   -- Inmaculada Marín
  (5, 4, 3, 14),   -- Gonzalo Rojas
  (5, 5, 3, 12),   -- Jordi Nieto
  (5, 11, 3, 13),  -- Lidia Prieto
  (5, 13, 3, 10),  -- Andrés López
  (5, 15, 3, 11);  -- Mercedes Vargas

-- Amarillo (8 players)
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos) VALUES
  (5, 6, 4, 8),    -- Sonia Sánchez
  (5, 7, 4, 7),    -- Juana Hidalgo
  (5, 8, 4, 9),    -- Joan Pascual
  (5, 9, 4, 6),    -- Álvaro Guerrero
  (5, 10, 4, 8),   -- Rafael Cano
  (5, 12, 4, 7),   -- Concepción León
  (5, 16, 4, 6),   -- Olga Santana
  (5, 20, 4, 5);   -- Jesus Torres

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
  (1::int, 3::int, 10::int),  -- Pedro Gallego
  (2,      3,       9),        -- Angela Pascual
  (3,      3,       8),        -- Inmaculada Marín
  (4,      3,      11),        -- Gonzalo Rojas
  (5,      3,       7),        -- Jordi Nieto
  (11,     3,       8),        -- Lidia Prieto
  (13,     3,       6),        -- Andrés López
  (15,     3,       9),        -- Mercedes Vargas
  (6,      4,       5),        -- Sonia Sánchez
  (7,      4,       4),        -- Juana Hidalgo
  (8,      4,       6),        -- Joan Pascual
  (9,      4,       4),        -- Álvaro Guerrero
  (10,     4,       6),        -- Rafael Cano
  (12,     4,       5),        -- Concepción León
  (14,     4,       4),        -- Marta Montero
  (16,     4,       3)         -- Olga Santana
) AS v(jugador_id, equipo_id, puntos)
CROSS JOIN (SELECT id FROM partidos WHERE fecha = '2024-10-05' AND temporada_id = 1) AS p;

-- =============================================
-- Match (2024-11-02): Rosa 3 - 5 Amarillo
-- =============================================
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos)
SELECT p.id, v.jugador_id, v.equipo_id, v.puntos
FROM (VALUES
  (1::int, 3::int,  6::int),   -- Pedro Gallego
  (3,      3,        5),        -- Inmaculada Marín
  (4,      3,        7),        -- Gonzalo Rojas
  (5,      3,        5),        -- Jordi Nieto
  (13,     3,        5),        -- Andrés López
  (15,     3,        4),        -- Mercedes Vargas
  (17,     3,        5),        -- Patricia Suarez
  (19,     3,        6),        -- Eva León
  (6,      4,       10),        -- Sonia Sánchez
  (7,      4,        9),        -- Juana Hidalgo
  (8,      4,       11),        -- Joan Pascual
  (9,      4,        8),        -- Álvaro Guerrero
  (10,     4,       10),        -- Rafael Cano
  (12,     4,        9),        -- Concepción León
  (14,     4,        8),        -- Marta Montero
  (18,     4,        7)         -- Consuelo Crespo
) AS v(jugador_id, equipo_id, puntos)
CROSS JOIN (SELECT id FROM partidos WHERE fecha = '2024-11-02' AND temporada_id = 1) AS p;

-- =============================================
-- Match (2024-11-20): Rosa 4 - 4 Amarillo (Draw)
-- =============================================
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos)
SELECT p.id, v.jugador_id, v.equipo_id, v.puntos
FROM (VALUES
  (1::int, 3::int,  8::int),   -- Pedro Gallego
  (2,      3,        7),        -- Angela Pascual
  (4,      3,        9),        -- Gonzalo Rojas
  (5,      3,        7),        -- Jordi Nieto
  (11,     3,        8),        -- Lidia Prieto
  (15,     3,        6),        -- Mercedes Vargas
  (17,     3,        7),        -- Patricia Suarez
  (19,     3,        8),        -- Eva León
  (6,      4,        7),        -- Sonia Sánchez
  (7,      4,        6),        -- Juana Hidalgo
  (8,      4,        8),        -- Joan Pascual
  (9,      4,        7),        -- Álvaro Guerrero
  (10,     4,        8),        -- Rafael Cano
  (12,     4,        6),        -- Concepción León
  (16,     4,        7),        -- Olga Santana
  (20,     4,        7)         -- Jesus Torres
) AS v(jugador_id, equipo_id, puntos)
CROSS JOIN (SELECT id FROM partidos WHERE fecha = '2024-11-20' AND temporada_id = 1) AS p;

-- =============================================
-- Match (2024-12-07): Rosa 6 - 3 Amarillo
-- =============================================
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos)
SELECT p.id, v.jugador_id, v.equipo_id, v.puntos
FROM (VALUES
  (1::int, 3::int, 13::int),   -- Pedro Gallego
  (2,      3,      11),         -- Angela Pascual
  (3,      3,      12),         -- Inmaculada Marín
  (4,      3,      14),         -- Gonzalo Rojas
  (5,      3,      10),         -- Jordi Nieto
  (11,     3,      11),         -- Lidia Prieto
  (13,     3,       9),         -- Andrés López
  (15,     3,      10),         -- Mercedes Vargas
  (6,      4,       6),         -- Sonia Sánchez
  (7,      4,       5),         -- Juana Hidalgo
  (8,      4,       7),         -- Joan Pascual
  (9,      4,       6),         -- Álvaro Guerrero
  (10,     4,       7),         -- Rafael Cano
  (12,     4,       5),         -- Concepción León
  (14,     4,       6),         -- Marta Montero
  (18,     4,       5)          -- Consuelo Crespo
) AS v(jugador_id, equipo_id, puntos)
CROSS JOIN (SELECT id FROM partidos WHERE fecha = '2024-12-07' AND temporada_id = 1) AS p;

-- =============================================
-- Match (2025-01-15): Rosa 3 - 5 Amarillo
-- =============================================
INSERT INTO alineaciones (partido_id, jugador_id, equipo_id, puntos)
SELECT p.id, v.jugador_id, v.equipo_id, v.puntos
FROM (VALUES
  (1::int, 3::int,  6::int),   -- Pedro Gallego
  (2,      3,        5),        -- Angela Pascual
  (3,      3,        5),        -- Inmaculada Marín
  (4,      3,        7),        -- Gonzalo Rojas
  (13,     3,        5),        -- Andrés López
  (15,     3,        4),        -- Mercedes Vargas
  (17,     3,        5),        -- Patricia Suarez
  (19,     3,        6),        -- Eva León
  (6,      4,       11),        -- Sonia Sánchez
  (7,      4,       10),        -- Juana Hidalgo
  (8,      4,       12),        -- Joan Pascual
  (9,      4,        9),        -- Álvaro Guerrero
  (10,     4,       11),        -- Rafael Cano
  (12,     4,        9),        -- Concepción León
  (16,     4,        8),        -- Olga Santana
  (20,     4,        7)         -- Jesus Torres
) AS v(jugador_id, equipo_id, puntos)
CROSS JOIN (SELECT id FROM partidos WHERE fecha = '2025-01-15' AND temporada_id = 1) AS p;

-- Cuentas locales de los 20 jugadores. Solo para el stack de Docker: en un
-- proyecto remoto el alta tiene que pasar por la Admin API de GoTrue.
-- Cada jugador N entra con jugadorN@futbolegas.com / password123.
-- Los tokens van como cadena vacía, no NULL: GoTrue los lee como texto.
DELETE FROM auth.identities
WHERE user_id IN (
  SELECT id FROM auth.users
  WHERE email ~ '^jugador([1-9]|1[0-9]|20)@futbolegas\.com$'
);
DELETE FROM auth.users
WHERE email ~ '^jugador([1-9]|1[0-9]|20)@futbolegas\.com$';

DO $$
DECLARE
  n integer;
  uid uuid;
  correo text;
BEGIN
  FOR n IN 1..20 LOOP
    uid := ('f0000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
    correo := 'jugador' || n::text || '@futbolegas.com';

    INSERT INTO auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      email_change,
      email_change_token_new,
      recovery_token
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      uid,
      'authenticated',
      'authenticated',
      correo,
      extensions.crypt('password123', extensions.gen_salt('bf')),
      NOW(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('email_verified', true),
      NOW(),
      NOW(),
      '',
      '',
      '',
      ''
    );

    INSERT INTO auth.identities (
      id,
      user_id,
      identity_data,
      provider,
      provider_id,
      last_sign_in_at,
      created_at,
      updated_at
    ) VALUES (
      uid,
      uid,
      jsonb_build_object(
        'sub', uid::text,
        'email', correo,
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      uid::text,
      NOW(),
      NOW(),
      NOW()
    );

    UPDATE public.jugadores
    SET user_id = uid
    WHERE id = n;
  END LOOP;
END $$;

-- El admin, el usuario sin rol y la cuenta sin ficha los crea
-- scripts/setup-test-env.sh después del reset, con la Admin API.
-- Aquí solo se asegura el rol si esa fila ya existe.
UPDATE auth.users
SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
WHERE email = 'admin@futbolegas.com';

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

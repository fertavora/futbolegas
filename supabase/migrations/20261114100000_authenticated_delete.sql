-- QA copia el esquema de producción: anon puede leer, insertar y actualizar,
-- y no hay política de DELETE. PostgREST responde 200 con [] y la fila sigue.
-- Lo mismo le pasa a authenticated. No se desactiva RLS y anon sigue sin DELETE
-- (la clave pública va en el bundle).
--
-- NO aplicar este archivo en producción. El runner local lo aplica solo.
-- En QA lo aplica el deploy de develop, en una transacción, si la versión
-- no está en schema_migrations. No copiarlo al esquema de prod.
--
-- El alcance no es "cualquier fila":
--   partidos: solo los que todavía no tienen goles (los de la suite).
--     También cubre un partido real recién programado y aún sin resultado.
--   alineaciones: solo las de esos partidos.
--   jugadores: solo dorsal >= 10000, el rango que usan las altas de la suite.
--     En QA el dorsal más alto de la plantilla está por debajo de 100.
-- Si el alta de usuarios está abierta, una cuenta nueva entra en authenticated
-- y hereda este alcance. Conviene tener el registro cerrado en QA.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'partidos'
      AND policyname = 'Allow delete for authenticated'
  ) THEN
    CREATE POLICY "Allow delete for authenticated" ON partidos
      FOR DELETE TO authenticated
      USING (equipo1_goles IS NULL AND equipo2_goles IS NULL);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'alineaciones'
      AND policyname = 'Allow delete for authenticated'
  ) THEN
    CREATE POLICY "Allow delete for authenticated" ON alineaciones
      FOR DELETE TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM partidos
          WHERE partidos.id = alineaciones.partido_id
            AND partidos.equipo1_goles IS NULL
            AND partidos.equipo2_goles IS NULL
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'jugadores'
      AND policyname = 'Allow delete for authenticated'
  ) THEN
    CREATE POLICY "Allow delete for authenticated" ON jugadores
      FOR DELETE TO authenticated
      USING (dorsal >= 10000);
  END IF;
END $$;

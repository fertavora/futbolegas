-- Escrituras solo para el administrador. Lectura pública en main.
-- Idempotente en dos esquemas:
--   * main / producción: no existe jugadores.user_id. Se quitan las
--     políticas Allow all y queda lectura pública + escritura admin.
--   * develop / QA: 20261111140000 ya creó is_admin() y las políticas
--     de jugadores (el teléfono no es público para authenticated).
--     Si existe user_id, no se tocan esas políticas ni los GRANT por
--     columna. En las otras tablas, si ya está "Admin write <tabla>",
--     no se duplica.

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin';
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

DO $$
DECLARE
  tiene_user_id boolean;
  tabla text;
  politica_admin text;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'jugadores'
      AND column_name = 'user_id'
  ) INTO tiene_user_id;

  -- Permisivas que se suman con OR. Fuera en los dos esquemas.
  FOREACH tabla IN ARRAY ARRAY['temporadas', 'equipos', 'jugadores', 'partidos', 'alineaciones']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS "Allow all operations" ON public.%I', tabla);
    EXECUTE format('DROP POLICY IF EXISTS "Allow delete for authenticated" ON public.%I', tabla);
  END LOOP;

  IF tiene_user_id THEN
    -- Políticas de esta migración, si un intento anterior las dejó.
    -- Las de develop (Public read, Read own or admin, Update own or admin, …) se quedan.
    DROP POLICY IF EXISTS "Lectura publica" ON public.jugadores;
    DROP POLICY IF EXISTS "Escritura admin" ON public.jugadores;
  ELSE
    DROP POLICY IF EXISTS "Allow public read access" ON public.jugadores;
    DROP POLICY IF EXISTS "Lectura publica" ON public.jugadores;
    DROP POLICY IF EXISTS "Escritura admin" ON public.jugadores;
    CREATE POLICY "Lectura publica" ON public.jugadores
      FOR SELECT TO anon, authenticated
      USING (true);
    CREATE POLICY "Escritura admin" ON public.jugadores
      FOR ALL TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
    GRANT SELECT ON TABLE public.jugadores TO anon, authenticated;
    GRANT INSERT, UPDATE, DELETE ON TABLE public.jugadores TO authenticated;
    REVOKE INSERT, UPDATE, DELETE ON TABLE public.jugadores FROM anon;
  END IF;

  FOREACH tabla IN ARRAY ARRAY['temporadas', 'equipos', 'partidos', 'alineaciones']
  LOOP
    politica_admin := 'Admin write ' || tabla;
    EXECUTE format('DROP POLICY IF EXISTS "Lectura publica" ON public.%I', tabla);
    EXECUTE format('DROP POLICY IF EXISTS "Escritura admin" ON public.%I', tabla);

    IF EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = tabla
        AND policyname = politica_admin
    ) THEN
      -- develop ya tiene lectura pública y escritura admin. Sin GRANT/REVOKE.
      CONTINUE;
    END IF;

    EXECUTE format('DROP POLICY IF EXISTS "Allow public read access" ON public.%I', tabla);
    EXECUTE format(
      'CREATE POLICY "Lectura publica" ON public.%I FOR SELECT TO anon, authenticated USING (true)',
      tabla
    );
    EXECUTE format(
      'CREATE POLICY "Escritura admin" ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())',
      tabla
    );
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO anon, authenticated', tabla);
    EXECUTE format('GRANT INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated', tabla);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON TABLE public.%I FROM anon', tabla);
  END LOOP;
END $$;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

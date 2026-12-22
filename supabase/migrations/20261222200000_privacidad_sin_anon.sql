-- Privacidad multi-grupo: ningún visitante anónimo lee datos de liga.
-- Las policies de authenticated siguen usando es_miembro_grupo / es_admin_grupo
-- / es_superadmin. El seed y db reset corren como postgres y no dependen de anon.
-- estado_invitacion sigue ejecutable por anon: la pantalla /invitacion/[token]
-- tiene que poder validar el enlace antes de iniciar sesión.

-- Equipos: catálogo de camisetas, también cerrado a anon.
DROP POLICY IF EXISTS "Lectura equipos" ON public.equipos;
DROP POLICY IF EXISTS "Allow public read access" ON public.equipos;
DROP POLICY IF EXISTS "Lectura publica" ON public.equipos;
CREATE POLICY "Miembro autenticado lee equipos" ON public.equipos
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);

-- Jugadores: fuera la policy anon (aunque USING false) y el GRANT de columnas.
DROP POLICY IF EXISTS "Anon no lee jugadores de grupo" ON public.jugadores;
DROP POLICY IF EXISTS "Public read jugadores" ON public.jugadores;
DROP POLICY IF EXISTS "Lectura publica" ON public.jugadores;
DROP POLICY IF EXISTS "Allow public read access" ON public.jugadores;

REVOKE ALL ON TABLE public.jugadores FROM anon;
REVOKE ALL ON TABLE public.equipos FROM anon;
REVOKE ALL ON TABLE public.temporadas FROM anon;
REVOKE ALL ON TABLE public.partidos FROM anon;
REVOKE ALL ON TABLE public.alineaciones FROM anon;
REVOKE ALL ON TABLE public.campeones_historicos FROM anon;
REVOKE ALL ON TABLE public.grupos FROM anon;
REVOKE ALL ON TABLE public.grupo_miembros FROM anon;
REVOKE ALL ON TABLE public.invitaciones FROM anon;
REVOKE ALL ON TABLE public.objeciones_nivel FROM anon;
REVOKE ALL ON TABLE public.avisos_equipos_armados FROM anon;
REVOKE ALL ON TABLE public.superadmins FROM anon;
REVOKE ALL ON TABLE public.push_subscriptions FROM anon;

-- Lecturas públicas residuales de migraciones antiguas, por si alguna policy
-- "Lectura publica" quedó en un esquema que no pasó por 20261222180000.
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (
        'anon' = ANY (roles)
        OR 'public' = ANY (roles)
      )
      AND cmd IN ('SELECT', 'ALL')
      AND tablename IN (
        'grupos', 'grupo_miembros', 'jugadores', 'temporadas', 'partidos',
        'alineaciones', 'equipos', 'objeciones_nivel', 'invitaciones',
        'campeones_historicos', 'avisos_equipos_armados', 'superadmins',
        'push_subscriptions'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- Recrear las policies authenticated que el DROP de arriba haya podido quitar
-- si alguna estaba declarada TO public. Las de 20261222180000 son TO authenticated
-- y no entran en ese bucle.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'temporadas' AND policyname = 'Miembro lee temporadas'
  ) THEN
    CREATE POLICY "Miembro lee temporadas" ON public.temporadas
      FOR SELECT TO authenticated
      USING (public.es_miembro_grupo(grupo_id));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'partidos' AND policyname = 'Miembro lee partidos'
  ) THEN
    CREATE POLICY "Miembro lee partidos" ON public.partidos
      FOR SELECT TO authenticated
      USING (public.es_miembro_grupo(grupo_id));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'alineaciones' AND policyname = 'Miembro lee alineaciones'
  ) THEN
    CREATE POLICY "Miembro lee alineaciones" ON public.alineaciones
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.partidos p
          WHERE p.id = alineaciones.partido_id
            AND public.es_miembro_grupo(p.grupo_id)
        )
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'jugadores' AND policyname = 'Lee jugadores del mismo grupo'
  ) THEN
    CREATE POLICY "Lee jugadores del mismo grupo" ON public.jugadores
      FOR SELECT TO authenticated
      USING (
        user_id = (SELECT auth.uid())
        OR public.comparte_grupo_con(id::bigint)
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'campeones_historicos' AND policyname = 'Miembro lee campeones'
  ) THEN
    CREATE POLICY "Miembro lee campeones" ON public.campeones_historicos
      FOR SELECT TO authenticated
      USING (public.es_miembro_grupo(grupo_id));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'equipos' AND policyname = 'Miembro autenticado lee equipos'
  ) THEN
    CREATE POLICY "Miembro autenticado lee equipos" ON public.equipos
      FOR SELECT TO authenticated
      USING ((SELECT auth.uid()) IS NOT NULL);
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public.clasificacion(INTEGER) FROM anon;
REVOKE EXECUTE ON FUNCTION public.jugadores_lista() FROM anon;
GRANT EXECUTE ON FUNCTION public.clasificacion(INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.jugadores_lista() TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

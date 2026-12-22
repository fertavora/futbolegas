-- Fase 1: grupos, membresía, superadmin, grupo_id y RLS.
-- Local y CI aplican este archivo con `supabase db reset`.
-- QA lo aplica el deploy de develop si esta versión no está en schema_migrations.
-- Producción lo aplica el workflow `prod-migrations.yml`.
-- No enlaza ni empuja a un proyecto remoto.
--
-- Los ids de jugadores/temporadas/partidos son integer aquí y pueden ser
-- bigint en producción: las FK copian el tipo real.

-- ---------------------------------------------------------------------------
-- Tipos reales
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  tipo_jugador text;
  tipo_temporada text;
  tipo_partido text;
BEGIN
  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod) INTO tipo_jugador
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.jugadores'::regclass AND a.attname = 'id' AND NOT a.attisdropped;

  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod) INTO tipo_temporada
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.temporadas'::regclass AND a.attname = 'id' AND NOT a.attisdropped;

  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod) INTO tipo_partido
  FROM pg_catalog.pg_attribute a
  WHERE a.attrelid = 'public.partidos'::regclass AND a.attname = 'id' AND NOT a.attisdropped;

  IF tipo_jugador IS NULL OR tipo_temporada IS NULL OR tipo_partido IS NULL THEN
    RAISE EXCEPTION 'faltan ids de jugadores, temporadas o partidos';
  END IF;

  CREATE TABLE IF NOT EXISTS public.grupos (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug text NOT NULL,
    nombre text NOT NULL,
    escudo_url text,
    dia_semana text,
    hora_habitual time,
    cupo_titulares integer NOT NULL DEFAULT 16,
    puntos_victoria integer NOT NULL DEFAULT 3,
    puntos_empate integer NOT NULL DEFAULT 1,
    puntos_derrota integer NOT NULL DEFAULT 0,
    creado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    archivado_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT grupos_slug_unique UNIQUE (slug),
    CONSTRAINT grupos_slug_kebab CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT grupos_nombre_no_vacio CHECK (length(btrim(nombre)) > 0),
    CONSTRAINT grupos_cupo_titulares_rango CHECK (cupo_titulares BETWEEN 4 AND 22),
    CONSTRAINT grupos_puntos_no_negativos CHECK (
      puntos_victoria >= 0 AND puntos_empate >= 0 AND puntos_derrota >= 0
    )
  );

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.grupo_miembros (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      grupo_id bigint NOT NULL REFERENCES public.grupos(id) ON DELETE CASCADE,
      jugador_id %1$s NOT NULL REFERENCES public.jugadores(id) ON DELETE CASCADE,
      rol text NOT NULL DEFAULT 'jugador',
      dorsal integer,
      nivel text,
      activo boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT grupo_miembros_grupo_jugador_unique UNIQUE (grupo_id, jugador_id),
      CONSTRAINT grupo_miembros_rol_check CHECK (rol IN ('admin', 'jugador')),
      CONSTRAINT grupo_miembros_nivel_check CHECK (
        nivel IS NULL OR nivel IN ('paquete', 'federado', 'leyenda')
      )
    )
  $ddl$, tipo_jugador);
END $$;

CREATE TABLE IF NOT EXISTS public.superadmins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.superadmins IS
  'Cuentas con gestión global. Solo migraciones o service role escriben aquí.';

CREATE INDEX IF NOT EXISTS idx_grupo_miembros_jugador ON public.grupo_miembros (jugador_id);
CREATE INDEX IF NOT EXISTS idx_grupo_miembros_grupo_activo ON public.grupo_miembros (grupo_id, activo);

DROP TRIGGER IF EXISTS update_grupos_updated_at ON public.grupos;
CREATE TRIGGER update_grupos_updated_at
  BEFORE UPDATE ON public.grupos
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- ---------------------------------------------------------------------------
-- grupo_id en tablas de liga
-- ---------------------------------------------------------------------------
ALTER TABLE public.temporadas ADD COLUMN IF NOT EXISTS grupo_id bigint REFERENCES public.grupos(id) ON DELETE CASCADE;
ALTER TABLE public.partidos ADD COLUMN IF NOT EXISTS grupo_id bigint REFERENCES public.grupos(id) ON DELETE CASCADE;
ALTER TABLE public.invitaciones ADD COLUMN IF NOT EXISTS grupo_id bigint REFERENCES public.grupos(id) ON DELETE CASCADE;
ALTER TABLE public.objeciones_nivel ADD COLUMN IF NOT EXISTS grupo_id bigint REFERENCES public.grupos(id) ON DELETE CASCADE;
ALTER TABLE public.campeones_historicos ADD COLUMN IF NOT EXISTS grupo_id bigint REFERENCES public.grupos(id) ON DELETE CASCADE;

-- Grupo inicial: los datos que ya existen siguen en un solo sitio.
INSERT INTO public.grupos (slug, nombre, escudo_url, cupo_titulares)
SELECT 'futbolegas', 'Futbolegas', '/futbolegas-logo.png', 16
WHERE NOT EXISTS (SELECT 1 FROM public.grupos WHERE slug = 'futbolegas');

UPDATE public.temporadas
SET grupo_id = (SELECT id FROM public.grupos WHERE slug = 'futbolegas')
WHERE grupo_id IS NULL;

UPDATE public.partidos p
SET grupo_id = t.grupo_id
FROM public.temporadas t
WHERE p.temporada_id = t.id
  AND p.grupo_id IS NULL;

UPDATE public.partidos
SET grupo_id = (SELECT id FROM public.grupos WHERE slug = 'futbolegas')
WHERE grupo_id IS NULL;

UPDATE public.invitaciones
SET grupo_id = (SELECT id FROM public.grupos WHERE slug = 'futbolegas')
WHERE grupo_id IS NULL;

UPDATE public.objeciones_nivel
SET grupo_id = (SELECT id FROM public.grupos WHERE slug = 'futbolegas')
WHERE grupo_id IS NULL;

UPDATE public.campeones_historicos c
SET grupo_id = t.grupo_id
FROM public.temporadas t
WHERE c.temporada_id = t.id
  AND c.grupo_id IS NULL;

UPDATE public.campeones_historicos
SET grupo_id = (SELECT id FROM public.grupos WHERE slug = 'futbolegas')
WHERE grupo_id IS NULL;

-- Copia rol, dorsal y nivel de la ficha global al grupo inicial.
INSERT INTO public.grupo_miembros (grupo_id, jugador_id, rol, dorsal, nivel, activo)
SELECT
  g.id,
  j.id,
  CASE WHEN j.es_admin THEN 'admin' ELSE 'jugador' END,
  j.dorsal,
  j.nivel,
  true
FROM public.jugadores j
CROSS JOIN public.grupos g
WHERE g.slug = 'futbolegas'
ON CONFLICT (grupo_id, jugador_id) DO NOTHING;

-- Cuentas con app_metadata.role = admin pasan a superadmin.
INSERT INTO public.superadmins (user_id)
SELECT u.id
FROM auth.users u
WHERE coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin'
ON CONFLICT (user_id) DO NOTHING;

ALTER TABLE public.temporadas ALTER COLUMN grupo_id SET NOT NULL;
ALTER TABLE public.partidos ALTER COLUMN grupo_id SET NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.invitaciones WHERE grupo_id IS NULL) THEN
    RAISE EXCEPTION 'invitaciones sin grupo_id tras el backfill';
  END IF;
  IF EXISTS (SELECT 1 FROM public.objeciones_nivel WHERE grupo_id IS NULL) THEN
    RAISE EXCEPTION 'objeciones_nivel sin grupo_id tras el backfill';
  END IF;
END $$;

ALTER TABLE public.invitaciones ALTER COLUMN grupo_id SET NOT NULL;
ALTER TABLE public.objeciones_nivel ALTER COLUMN grupo_id SET NOT NULL;
ALTER TABLE public.campeones_historicos ALTER COLUMN grupo_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_temporadas_grupo ON public.temporadas (grupo_id);
CREATE INDEX IF NOT EXISTS idx_partidos_grupo ON public.partidos (grupo_id);
CREATE INDEX IF NOT EXISTS idx_invitaciones_grupo ON public.invitaciones (grupo_id);
CREATE INDEX IF NOT EXISTS idx_objeciones_grupo ON public.objeciones_nivel (grupo_id);

-- Dos grupos pueden jugar a la misma hora.
ALTER TABLE public.partidos DROP CONSTRAINT IF EXISTS unique_partidos_fecha;
ALTER TABLE public.partidos DROP CONSTRAINT IF EXISTS unique_partidos_grupo_fecha;
ALTER TABLE public.partidos
  ADD CONSTRAINT unique_partidos_grupo_fecha UNIQUE (grupo_id, fecha);

-- ---------------------------------------------------------------------------
-- Helpers de permiso
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.jwt_es_admin_legado()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin';
$$;

CREATE OR REPLACE FUNCTION public.es_superadmin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.jwt_es_admin_legado()
    OR EXISTS (
      SELECT 1
      FROM public.superadmins s
      WHERE s.user_id = (SELECT auth.uid())
    );
$$;

CREATE OR REPLACE FUNCTION public.jugador_id_sesion()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT j.id::bigint
  FROM public.jugadores j
  WHERE j.user_id = (SELECT auth.uid())
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.es_miembro_grupo(p_grupo_id bigint)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.es_superadmin()
    OR EXISTS (
      SELECT 1
      FROM public.grupo_miembros gm
      JOIN public.jugadores j ON j.id = gm.jugador_id
      WHERE gm.grupo_id = p_grupo_id
        AND gm.activo
        AND j.user_id = (SELECT auth.uid())
    );
$$;

CREATE OR REPLACE FUNCTION public.es_admin_grupo(p_grupo_id bigint)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.es_superadmin()
    OR EXISTS (
      SELECT 1
      FROM public.grupo_miembros gm
      JOIN public.jugadores j ON j.id = gm.jugador_id
      WHERE gm.grupo_id = p_grupo_id
        AND gm.activo
        AND gm.rol = 'admin'
        AND j.user_id = (SELECT auth.uid())
    );
$$;

CREATE OR REPLACE FUNCTION public.comparte_grupo_con(p_jugador_id bigint)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.es_superadmin()
    OR p_jugador_id = public.jugador_id_sesion()
    OR EXISTS (
      SELECT 1
      FROM public.grupo_miembros mio
      JOIN public.grupo_miembros otro
        ON otro.grupo_id = mio.grupo_id
       AND otro.activo
      WHERE mio.jugador_id = public.jugador_id_sesion()
        AND mio.activo
        AND otro.jugador_id = p_jugador_id
    );
$$;

-- is_admin(): superadmin o admin de algún grupo. Las escrituras de fila
-- concretas usan es_admin_grupo(grupo_id).
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.es_superadmin()
    OR EXISTS (
      SELECT 1
      FROM public.grupo_miembros gm
      JOIN public.jugadores j ON j.id = gm.jugador_id
      WHERE gm.activo
        AND gm.rol = 'admin'
        AND j.user_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.jugadores
      WHERE user_id = (SELECT auth.uid())
        AND es_admin
    );
$$;

REVOKE ALL ON FUNCTION public.jwt_es_admin_legado() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.es_superadmin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.jugador_id_sesion() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.es_miembro_grupo(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.es_admin_grupo(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.comparte_grupo_con(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.jwt_es_admin_legado() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.es_superadmin() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.jugador_id_sesion() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.es_miembro_grupo(bigint) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.es_admin_grupo(bigint) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.comparte_grupo_con(bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Superadmin: nadie autenticado escribe la tabla
-- ---------------------------------------------------------------------------
ALTER TABLE public.superadmins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.superadmins FROM PUBLIC;
REVOKE ALL ON TABLE public.superadmins FROM anon;
REVOKE ALL ON TABLE public.superadmins FROM authenticated;
GRANT ALL ON TABLE public.superadmins TO service_role;

CREATE POLICY "Superadmin lee superadmins" ON public.superadmins
  FOR SELECT TO authenticated
  USING ((SELECT public.es_superadmin()) OR user_id = (SELECT auth.uid()));

-- ---------------------------------------------------------------------------
-- RLS grupos y miembros
-- ---------------------------------------------------------------------------
ALTER TABLE public.grupos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grupo_miembros ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.grupos FROM PUBLIC;
REVOKE ALL ON TABLE public.grupos FROM anon;
GRANT SELECT ON TABLE public.grupos TO authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.grupos TO authenticated;
GRANT ALL ON TABLE public.grupos TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

REVOKE ALL ON TABLE public.grupo_miembros FROM PUBLIC;
REVOKE ALL ON TABLE public.grupo_miembros FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.grupo_miembros TO authenticated;
GRANT ALL ON TABLE public.grupo_miembros TO service_role;

DROP POLICY IF EXISTS "Miembro lee su grupo" ON public.grupos;
CREATE POLICY "Miembro lee su grupo" ON public.grupos
  FOR SELECT TO authenticated
  USING ((SELECT public.es_superadmin()) OR public.es_miembro_grupo(id));

DROP POLICY IF EXISTS "Admin grupo actualiza grupo" ON public.grupos;
CREATE POLICY "Admin grupo actualiza grupo" ON public.grupos
  FOR UPDATE TO authenticated
  USING (public.es_admin_grupo(id))
  WITH CHECK (public.es_admin_grupo(id));

DROP POLICY IF EXISTS "Superadmin inserta grupo" ON public.grupos;
CREATE POLICY "Superadmin inserta grupo" ON public.grupos
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.es_superadmin()));

DROP POLICY IF EXISTS "Superadmin borra grupo" ON public.grupos;
CREATE POLICY "Superadmin borra grupo" ON public.grupos
  FOR DELETE TO authenticated
  USING ((SELECT public.es_superadmin()));

DROP POLICY IF EXISTS "Miembro lee miembros del grupo" ON public.grupo_miembros;
CREATE POLICY "Miembro lee miembros del grupo" ON public.grupo_miembros
  FOR SELECT TO authenticated
  USING (public.es_miembro_grupo(grupo_id));

DROP POLICY IF EXISTS "Admin grupo escribe miembros" ON public.grupo_miembros;
CREATE POLICY "Admin grupo escribe miembros" ON public.grupo_miembros
  FOR ALL TO authenticated
  USING (public.es_admin_grupo(grupo_id))
  WITH CHECK (public.es_admin_grupo(grupo_id));

-- ---------------------------------------------------------------------------
-- RLS de liga: sustituye lectura pública
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow public read access" ON public.temporadas;
DROP POLICY IF EXISTS "Allow public read access" ON public.partidos;
DROP POLICY IF EXISTS "Allow public read access" ON public.alineaciones;
DROP POLICY IF EXISTS "Allow public read access" ON public.equipos;
DROP POLICY IF EXISTS "Lectura publica" ON public.temporadas;
DROP POLICY IF EXISTS "Lectura publica" ON public.partidos;
DROP POLICY IF EXISTS "Lectura publica" ON public.alineaciones;
DROP POLICY IF EXISTS "Lectura publica" ON public.equipos;
DROP POLICY IF EXISTS "Lectura publica" ON public.campeones_historicos;
DROP POLICY IF EXISTS "Public read jugadores" ON public.jugadores;
DROP POLICY IF EXISTS "Read own or admin jugadores" ON public.jugadores;
DROP POLICY IF EXISTS "Admin write temporadas" ON public.temporadas;
DROP POLICY IF EXISTS "Admin write partidos" ON public.partidos;
DROP POLICY IF EXISTS "Admin write alineaciones" ON public.alineaciones;
DROP POLICY IF EXISTS "Admin write equipos" ON public.equipos;
DROP POLICY IF EXISTS "Escritura admin" ON public.temporadas;
DROP POLICY IF EXISTS "Escritura admin" ON public.partidos;
DROP POLICY IF EXISTS "Escritura admin" ON public.alineaciones;
DROP POLICY IF EXISTS "Escritura admin" ON public.equipos;
DROP POLICY IF EXISTS "Escritura admin" ON public.campeones_historicos;
DROP POLICY IF EXISTS "Admin lee objeciones" ON public.objeciones_nivel;
DROP POLICY IF EXISTS "Admin resuelve objeciones" ON public.objeciones_nivel;
DROP POLICY IF EXISTS "Admin borra objeciones" ON public.objeciones_nivel;
DROP POLICY IF EXISTS "Admin gestiona invitaciones" ON public.invitaciones;
DROP POLICY IF EXISTS "Admin lee avisos de equipos" ON public.avisos_equipos_armados;
DROP POLICY IF EXISTS "Admin registra avisos de equipos" ON public.avisos_equipos_armados;
DROP POLICY IF EXISTS "Admin borra avisos de equipos" ON public.avisos_equipos_armados;
DROP POLICY IF EXISTS "Admin insert jugadores" ON public.jugadores;
DROP POLICY IF EXISTS "Admin delete jugadores" ON public.jugadores;
DROP POLICY IF EXISTS "Update own or admin jugadores" ON public.jugadores;

-- Equipos (catálogo de camisetas) siguen visibles con sesión o anon:
-- no llevan datos de un grupo.
CREATE POLICY "Lectura equipos" ON public.equipos
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "Admin escribe equipos" ON public.equipos
  FOR ALL TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "Miembro lee temporadas" ON public.temporadas
  FOR SELECT TO authenticated
  USING (public.es_miembro_grupo(grupo_id));

CREATE POLICY "Admin grupo escribe temporadas" ON public.temporadas
  FOR ALL TO authenticated
  USING (public.es_admin_grupo(grupo_id))
  WITH CHECK (public.es_admin_grupo(grupo_id));

CREATE POLICY "Miembro lee partidos" ON public.partidos
  FOR SELECT TO authenticated
  USING (public.es_miembro_grupo(grupo_id));

CREATE POLICY "Admin grupo escribe partidos" ON public.partidos
  FOR ALL TO authenticated
  USING (public.es_admin_grupo(grupo_id))
  WITH CHECK (public.es_admin_grupo(grupo_id));

CREATE POLICY "Miembro lee alineaciones" ON public.alineaciones
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.partidos p
      WHERE p.id = alineaciones.partido_id
        AND public.es_miembro_grupo(p.grupo_id)
    )
  );

CREATE POLICY "Admin grupo escribe alineaciones" ON public.alineaciones
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.partidos p
      WHERE p.id = alineaciones.partido_id
        AND public.es_admin_grupo(p.grupo_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.partidos p
      WHERE p.id = alineaciones.partido_id
        AND public.es_admin_grupo(p.grupo_id)
    )
  );

CREATE POLICY "Lee jugadores del mismo grupo" ON public.jugadores
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.comparte_grupo_con(id::bigint)
  );

-- Las páginas públicas leían con el rol anon. Fase 1 cierra esa lectura:
-- sin sesión no hay filas de liga. El GRANT por columnas de anon se queda
-- para no romper un SELECT que ahora devuelve vacío.
CREATE POLICY "Anon no lee jugadores de grupo" ON public.jugadores
  FOR SELECT TO anon
  USING (false);

CREATE POLICY "Admin grupo inserta jugadores" ON public.jugadores
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "Update own or admin jugadores" ON public.jugadores
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()) OR user_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT public.is_admin()) OR user_id = (SELECT auth.uid()));

CREATE POLICY "Admin grupo borra jugadores" ON public.jugadores
  FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

CREATE POLICY "Miembro lee campeones" ON public.campeones_historicos
  FOR SELECT TO authenticated
  USING (public.es_miembro_grupo(grupo_id));

CREATE POLICY "Admin grupo escribe campeones" ON public.campeones_historicos
  FOR ALL TO authenticated
  USING (public.es_admin_grupo(grupo_id))
  WITH CHECK (public.es_admin_grupo(grupo_id));

CREATE POLICY "Admin grupo lee objeciones" ON public.objeciones_nivel
  FOR SELECT TO authenticated
  USING (public.es_admin_grupo(grupo_id));

CREATE POLICY "Admin grupo resuelve objeciones" ON public.objeciones_nivel
  FOR UPDATE TO authenticated
  USING (public.es_admin_grupo(grupo_id))
  WITH CHECK (public.es_admin_grupo(grupo_id));

CREATE POLICY "Admin grupo borra objeciones" ON public.objeciones_nivel
  FOR DELETE TO authenticated
  USING (public.es_admin_grupo(grupo_id));

CREATE POLICY "Admin grupo gestiona invitaciones" ON public.invitaciones
  FOR ALL TO authenticated
  USING (public.es_admin_grupo(grupo_id))
  WITH CHECK (public.es_admin_grupo(grupo_id));

CREATE POLICY "Admin grupo lee avisos de equipos" ON public.avisos_equipos_armados
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.partidos p
      WHERE p.id = avisos_equipos_armados.partido_id
        AND public.es_admin_grupo(p.grupo_id)
    )
  );

CREATE POLICY "Admin grupo registra avisos de equipos" ON public.avisos_equipos_armados
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.partidos p
      WHERE p.id = avisos_equipos_armados.partido_id
        AND public.es_admin_grupo(p.grupo_id)
    )
  );

CREATE POLICY "Admin grupo borra avisos de equipos" ON public.avisos_equipos_armados
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.partidos p
      WHERE p.id = avisos_equipos_armados.partido_id
        AND public.es_admin_grupo(p.grupo_id)
    )
  );

-- ---------------------------------------------------------------------------
-- Clasificación e historial acotados al grupo de la temporada
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.clasificacion(INTEGER);

CREATE FUNCTION public.clasificacion(temp_id INTEGER)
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
  LEFT JOIN public.alineaciones a ON a.jugador_id = j.id
  LEFT JOIN public.partidos p
    ON p.id = a.partido_id
   AND p.temporada_id = temp_id
   AND p.grupo_id = v_grupo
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

-- ---------------------------------------------------------------------------
-- Inscripción: hay que ser miembro del grupo del partido.
-- El cupo sale de grupos.cupo_titulares.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_inscripcion_partido(
  p_partido_id integer,
  p_estado text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_jugador integer;
  v_fecha timestamptz;
  v_grupo bigint;
  v_cupo integer;
  v_id integer;
  v_anterior text;
  v_orden bigint;
  v_titulares integer;
  v_pendiente boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_sesion');
  END IF;

  IF p_estado IS NULL OR p_estado NOT IN ('titular', 'suplente', 'baja') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'estado_invalido');
  END IF;

  IF p_partido_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'partido_no_encontrado');
  END IF;

  SELECT j.id INTO v_jugador
  FROM public.jugadores j
  WHERE j.user_id = v_uid;

  IF v_jugador IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_ficha');
  END IF;

  SELECT p.fecha, p.grupo_id INTO v_fecha, v_grupo
  FROM public.partidos p
  WHERE p.id = p_partido_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'partido_no_encontrado');
  END IF;

  IF NOT public.es_miembro_grupo(v_grupo) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'partido_no_encontrado');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.grupo_miembros gm
    WHERE gm.grupo_id = v_grupo
      AND gm.jugador_id = v_jugador
      AND gm.activo
  ) AND NOT public.es_superadmin() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_ficha');
  END IF;

  IF NOT public.inscripcion_partido_abierta(v_fecha) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'inscripcion_cerrada');
  END IF;

  SELECT g.cupo_titulares INTO v_cupo
  FROM public.grupos g
  WHERE g.id = v_grupo;
  v_cupo := coalesce(v_cupo, 16);

  SELECT a.id, a.estado, a.orden_llegada, a.pendiente_confirmacion
  INTO v_id, v_anterior, v_orden, v_pendiente
  FROM public.alineaciones a
  WHERE a.partido_id = p_partido_id
    AND a.jugador_id = v_jugador
  FOR UPDATE;

  IF v_id IS NOT NULL AND v_anterior = p_estado THEN
    IF v_pendiente THEN
      UPDATE public.alineaciones
      SET pendiente_confirmacion = false
      WHERE id = v_id;
    END IF;

    RETURN jsonb_build_object(
      'ok', true,
      'id', v_id,
      'estado', p_estado,
      'estado_anterior', v_anterior,
      'orden_llegada', v_orden,
      'pendiente_confirmacion', false,
      'jugador_id', v_jugador
    );
  END IF;

  IF p_estado = 'titular' AND v_anterior IS DISTINCT FROM 'titular' THEN
    SELECT count(*)::integer INTO v_titulares
    FROM public.alineaciones a
    WHERE a.partido_id = p_partido_id
      AND a.estado = 'titular'
      AND a.jugador_id IS DISTINCT FROM v_jugador;

    IF v_titulares >= v_cupo THEN
      RETURN jsonb_build_object('ok', false, 'code', 'cupo_titulares');
    END IF;
  END IF;

  IF p_estado = 'suplente' AND v_anterior IS DISTINCT FROM 'suplente' THEN
    v_orden := nextval('public.alineaciones_orden_llegada_seq');
  ELSIF p_estado IS DISTINCT FROM 'suplente' THEN
    v_orden := NULL;
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.alineaciones (
      partido_id,
      jugador_id,
      estado,
      orden_llegada,
      baja_titular_en,
      pendiente_confirmacion
    )
    VALUES (
      p_partido_id,
      v_jugador,
      p_estado,
      v_orden,
      NULL,
      false
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.alineaciones
    SET estado = p_estado,
        orden_llegada = v_orden,
        pendiente_confirmacion = false,
        baja_titular_en = CASE
          WHEN p_estado = 'baja' AND v_anterior = 'titular' THEN now()
          ELSE NULL
        END
    WHERE id = v_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_id,
    'estado', p_estado,
    'estado_anterior', v_anterior,
    'orden_llegada', v_orden,
    'pendiente_confirmacion', false,
    'jugador_id', v_jugador
  );
END;
$$;

-- El alta de admin comprueba el grupo del partido.
CREATE OR REPLACE FUNCTION public.agregar_jugador_partido(
  p_partido_id integer,
  p_jugador_id integer,
  p_estado text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_orden bigint;
  v_titulares integer;
  v_id integer;
  v_grupo bigint;
  v_cupo integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_permiso');
  END IF;

  SELECT p.grupo_id INTO v_grupo
  FROM public.partidos p
  WHERE p.id = p_partido_id;

  IF v_grupo IS NULL OR NOT public.es_admin_grupo(v_grupo) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sin_permiso');
  END IF;

  IF p_estado IS NULL OR p_estado NOT IN ('titular', 'suplente', 'baja') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'estado_invalido');
  END IF;

  IF p_partido_id IS NULL OR p_jugador_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'datos_invalidos');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.grupo_miembros gm
    WHERE gm.grupo_id = v_grupo
      AND gm.jugador_id = p_jugador_id
      AND gm.activo
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'datos_invalidos');
  END IF;

  PERFORM 1 FROM public.partidos WHERE id = p_partido_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'partido_no_encontrado');
  END IF;

  SELECT g.cupo_titulares INTO v_cupo FROM public.grupos g WHERE g.id = v_grupo;
  v_cupo := coalesce(v_cupo, 16);

  SELECT a.id INTO v_id
  FROM public.alineaciones a
  WHERE a.partido_id = p_partido_id
    AND a.jugador_id = p_jugador_id
  FOR UPDATE;

  IF v_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', '23505');
  END IF;

  IF p_estado = 'titular' THEN
    SELECT count(*)::integer INTO v_titulares
    FROM public.alineaciones a
    WHERE a.partido_id = p_partido_id
      AND a.estado = 'titular';
    IF v_titulares >= v_cupo THEN
      RETURN jsonb_build_object('ok', false, 'code', 'cupo_titulares');
    END IF;
  END IF;

  IF p_estado = 'suplente' THEN
    v_orden := nextval('public.alineaciones_orden_llegada_seq');
  ELSE
    v_orden := NULL;
  END IF;

  INSERT INTO public.alineaciones (
    partido_id, jugador_id, estado, orden_llegada, baja_titular_en
  )
  VALUES (p_partido_id, p_jugador_id, p_estado, v_orden, NULL)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_id,
    'estado', p_estado,
    'orden_llegada', v_orden,
    'jugador_id', p_jugador_id,
    'partido_id', p_partido_id
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'code', '23505');
END;
$$;

-- Push: solo suscripciones de miembros del grupo del partido, si se pasa.
CREATE OR REPLACE FUNCTION public.listar_push_suscripciones()
RETURNS TABLE (
  id integer,
  endpoint text,
  p256dh text,
  auth text,
  jugador_id integer,
  user_id uuid,
  es_admin boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT s.id, s.endpoint, s.p256dh, s.auth, s.jugador_id, s.user_id, s.es_admin
    FROM public.push_subscriptions AS s;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_jugador_admin(p_jugador_id integer, p_es_admin boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user uuid;
  v_super boolean;
  v_grupo bigint;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_es_admin IS NULL THEN
    RAISE EXCEPTION 'valor no valido' USING ERRCODE = '22023';
  END IF;

  SELECT user_id INTO v_user
  FROM public.jugadores
  WHERE id = p_jugador_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'jugador no encontrado' USING ERRCODE = 'P0002';
  END IF;

  v_super := public.es_superadmin();

  IF p_es_admin THEN
    IF v_user IS NULL THEN
      RAISE EXCEPTION 'sin cuenta vinculada' USING ERRCODE = '22023';
    END IF;
  ELSE
    IF NOT v_super AND v_user IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- El grupo activo lo marca la cookie de la app; aquí se actualiza
  -- cualquier membresía del jugador en grupos que el llamante administra.
  UPDATE public.grupo_miembros gm
  SET rol = CASE WHEN p_es_admin THEN 'admin' ELSE 'jugador' END
  WHERE gm.jugador_id = p_jugador_id
    AND (v_super OR public.es_admin_grupo(gm.grupo_id));

  PERFORM set_config('app.trusted_jugador_admin', 'on', true);
  UPDATE public.jugadores
  SET es_admin = p_es_admin
  WHERE id = p_jugador_id;
END;
$$;

-- Listado global para el panel. SECURITY DEFINER y solo superadmin.
CREATE OR REPLACE FUNCTION public.superadmin_metricas()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.es_superadmin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'grupos', (SELECT count(*) FROM public.grupos),
    'usuarios', (SELECT count(*) FROM auth.users),
    'partidos', (SELECT count(*) FROM public.partidos)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.superadmin_listar_grupos()
RETURNS TABLE (
  id bigint,
  slug text,
  nombre text,
  escudo_url text,
  archivado_at timestamptz,
  miembros bigint,
  admins bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.es_superadmin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    g.id,
    g.slug,
    g.nombre,
    g.escudo_url,
    g.archivado_at,
    count(gm.id) FILTER (WHERE gm.activo),
    count(gm.id) FILTER (WHERE gm.activo AND gm.rol = 'admin')
  FROM public.grupos g
  LEFT JOIN public.grupo_miembros gm ON gm.grupo_id = g.id
  GROUP BY g.id
  ORDER BY g.nombre;
END;
$$;

CREATE OR REPLACE FUNCTION public.superadmin_listar_usuarios(p_busqueda text DEFAULT NULL)
RETURNS TABLE (
  user_id uuid,
  email text,
  jugador_id bigint,
  nombre text,
  es_superadmin boolean,
  grupos jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.es_superadmin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    u.id,
    u.email::text,
    j.id::bigint,
    j.nombre::text,
    EXISTS (SELECT 1 FROM public.superadmins s WHERE s.user_id = u.id)
      OR coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin',
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', g.id,
        'slug', g.slug,
        'nombre', g.nombre,
        'rol', gm.rol,
        'activo', gm.activo
      ) ORDER BY g.nombre)
      FROM public.grupo_miembros gm
      JOIN public.grupos g ON g.id = gm.grupo_id
      WHERE gm.jugador_id = j.id
    ), '[]'::jsonb)
  FROM auth.users u
  LEFT JOIN public.jugadores j ON j.user_id = u.id
  WHERE p_busqueda IS NULL
     OR btrim(p_busqueda) = ''
     OR u.email ILIKE '%' || btrim(p_busqueda) || '%'
     OR coalesce(j.nombre, '') ILIKE '%' || btrim(p_busqueda) || '%'
  ORDER BY u.email;
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_metricas() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.superadmin_listar_grupos() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.superadmin_listar_usuarios(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_metricas() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.superadmin_listar_grupos() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.superadmin_listar_usuarios(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.insertar_campeones_temporadas_cerradas()
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $func$
DECLARE
  empate record;
BEGIN
  FOR empate IN
    SELECT cerrada.nombre, cuenta.n AS empatados
    FROM (
      SELECT t.id, t.nombre
      FROM public.temporadas t
      WHERE t.fecha_fin < (timezone('Europe/Madrid', now()))::date
        AND EXISTS (
          SELECT 1 FROM public.partidos p WHERE p.temporada_id = t.id
        )
    ) AS cerrada
    JOIN LATERAL (
      SELECT c.puntos, c.jugados
      FROM public.clasificacion(cerrada.id::integer) AS c
      ORDER BY c.puntos DESC, c.jugados DESC, c.nombre ASC
      LIMIT 1
    ) AS primero ON true
    JOIN LATERAL (
      SELECT count(*) AS n
      FROM public.clasificacion(cerrada.id::integer) AS c
      WHERE c.puntos = primero.puntos
        AND c.jugados = primero.jugados
    ) AS cuenta ON cuenta.n > 1
  LOOP
    RAISE NOTICE 'EMPATE_CAMPEON temporada=% empatados=%', empate.nombre, empate.empatados;
  END LOOP;

  INSERT INTO public.campeones_historicos (temporada_id, jugador_id, grupo_id)
  SELECT cerrada.id, j.id, cerrada.grupo_id
  FROM (
    SELECT t.id, t.grupo_id
    FROM public.temporadas t
    WHERE t.fecha_fin < (timezone('Europe/Madrid', now()))::date
      AND EXISTS (
        SELECT 1 FROM public.partidos p WHERE p.temporada_id = t.id
      )
  ) AS cerrada
  JOIN LATERAL (
    SELECT c.id
    FROM public.clasificacion(cerrada.id::integer) AS c
    ORDER BY c.puntos DESC, c.jugados DESC, c.nombre ASC
    LIMIT 1
  ) AS c ON true
  JOIN public.jugadores j ON j.id = c.id
  ON CONFLICT DO NOTHING;
END;
$func$;

CREATE OR REPLACE FUNCTION public.asignar_grupo_objecion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.grupo_id IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT mio.grupo_id INTO NEW.grupo_id
  FROM public.grupo_miembros mio
  JOIN public.grupo_miembros otro
    ON otro.grupo_id = mio.grupo_id
   AND otro.jugador_id = NEW.jugador_objetado_id
   AND otro.activo
  WHERE mio.jugador_id = NEW.jugador_objetor_id
    AND mio.activo
  ORDER BY mio.grupo_id
  LIMIT 1;
  IF NEW.grupo_id IS NULL THEN
    RAISE EXCEPTION 'objecion sin grupo compartido' USING ERRCODE = '23502';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS asignar_grupo_objecion ON public.objeciones_nivel;
CREATE TRIGGER asignar_grupo_objecion
  BEFORE INSERT ON public.objeciones_nivel
  FOR EACH ROW
  EXECUTE FUNCTION public.asignar_grupo_objecion();

CREATE OR REPLACE FUNCTION public.asignar_grupo_invitacion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.grupo_id IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.jugador_id IS NOT NULL THEN
    SELECT gm.grupo_id INTO NEW.grupo_id
    FROM public.grupo_miembros gm
    WHERE gm.jugador_id = NEW.jugador_id
      AND gm.activo
    ORDER BY gm.grupo_id
    LIMIT 1;
  END IF;
  IF NEW.grupo_id IS NULL THEN
    SELECT g.id INTO NEW.grupo_id FROM public.grupos g ORDER BY g.id LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS asignar_grupo_invitacion ON public.invitaciones;
CREATE TRIGGER asignar_grupo_invitacion
  BEFORE INSERT ON public.invitaciones
  FOR EACH ROW
  EXECUTE FUNCTION public.asignar_grupo_invitacion();

NOTIFY pgrst, 'reload schema';

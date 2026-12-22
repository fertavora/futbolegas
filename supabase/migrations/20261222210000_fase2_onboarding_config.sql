-- Fase 2: onboarding, invitaciones reutilizables /unirme, camisetas por grupo
-- y recálculo de puntos. Timestamp posterior a 20261222200000.
-- Local y CI aplican este archivo con `supabase db reset`.
-- QA lo aplica el deploy de develop. Producción, el workflow manual.
-- No enlaza ni empuja a un proyecto remoto.

-- ---------------------------------------------------------------------------
-- Camisetas del grupo
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.camisetas_grupo (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id bigint NOT NULL REFERENCES public.grupos(id) ON DELETE CASCADE,
  equipo_id integer NOT NULL REFERENCES public.equipos(id) ON DELETE RESTRICT,
  nombre text NOT NULL,
  color text NOT NULL,
  camiseta text,
  orden integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT camisetas_grupo_nombre_no_vacio CHECK (length(btrim(nombre)) > 0),
  CONSTRAINT camisetas_grupo_color_hex CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  CONSTRAINT camisetas_grupo_camiseta_ruta CHECK (
    camiseta IS NULL OR camiseta ~ '^/[A-Za-z0-9._-]+$'
  ),
  CONSTRAINT camisetas_grupo_grupo_orden UNIQUE (grupo_id, orden),
  CONSTRAINT camisetas_grupo_grupo_equipo UNIQUE (grupo_id, equipo_id)
);

CREATE INDEX IF NOT EXISTS idx_camisetas_grupo_grupo ON public.camisetas_grupo (grupo_id, orden);

DROP TRIGGER IF EXISTS update_camisetas_grupo_updated_at ON public.camisetas_grupo;
CREATE TRIGGER update_camisetas_grupo_updated_at
  BEFORE UPDATE ON public.camisetas_grupo
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- El catálogo global ya no exige un nombre único: dos grupos pueden llamarse Blanco.
ALTER TABLE public.equipos DROP CONSTRAINT IF EXISTS equipos_nombre_key;

-- Enlace reutilizable /unirme/[token]. El token en claro no se guarda.
CREATE TABLE IF NOT EXISTS public.enlaces_unirse (
  grupo_id bigint PRIMARY KEY REFERENCES public.grupos(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Los grupos que ya existen conservan el marcador 5 / 2 / 1 del cálculo actual.
UPDATE public.grupos
SET puntos_victoria = 5,
    puntos_empate = 2,
    puntos_derrota = 1
WHERE puntos_victoria = 3
  AND puntos_empate = 1
  AND puntos_derrota = 0;

-- En un reset local el seed llega después: si aún no hay equipos, se crean
-- Rosa y Amarillo para poder rellenar las camisetas del grupo inicial.
INSERT INTO public.equipos (nombre, color, camiseta)
SELECT 'Rosa', '#cc379b', '/rosa.png'
WHERE NOT EXISTS (SELECT 1 FROM public.equipos WHERE lower(nombre) = 'rosa');

INSERT INTO public.equipos (nombre, color, camiseta)
SELECT 'Amarillo', '#b2cf01', '/amarillo.png'
WHERE NOT EXISTS (SELECT 1 FROM public.equipos WHERE lower(nombre) = 'amarillo');

-- Backfill: cada grupo recibe las dos camisetas que ya usan sus partidos,
-- o Rosa y Amarillo si todavía no ha jugado.
DO $$
DECLARE
  g record;
  e1 integer;
  e2 integer;
  n1 text;
  n2 text;
  c1 text;
  c2 text;
  p1 text;
  p2 text;
BEGIN
  FOR g IN SELECT id FROM public.grupos LOOP
    IF EXISTS (SELECT 1 FROM public.camisetas_grupo WHERE grupo_id = g.id) THEN
      CONTINUE;
    END IF;

    SELECT p.equipo1_id, p.equipo2_id
      INTO e1, e2
    FROM public.partidos p
    WHERE p.grupo_id = g.id
    ORDER BY p.id
    LIMIT 1;

    IF e1 IS NULL OR e2 IS NULL OR e1 = e2 THEN
      SELECT id INTO e1 FROM public.equipos WHERE lower(nombre) = 'rosa' ORDER BY id LIMIT 1;
      SELECT id INTO e2 FROM public.equipos WHERE lower(nombre) = 'amarillo' ORDER BY id LIMIT 1;
    END IF;

    IF e1 IS NULL OR e2 IS NULL THEN
      SELECT id INTO e1 FROM public.equipos ORDER BY id LIMIT 1;
      SELECT id INTO e2 FROM public.equipos WHERE id IS DISTINCT FROM e1 ORDER BY id LIMIT 1;
    END IF;

    IF e1 IS NULL OR e2 IS NULL THEN
      RAISE EXCEPTION 'no hay equipos para el backfill de camisetas del grupo %', g.id;
    END IF;

    SELECT nombre, color, camiseta INTO n1, c1, p1 FROM public.equipos WHERE id = e1;
    SELECT nombre, color, camiseta INTO n2, c2, p2 FROM public.equipos WHERE id = e2;

    INSERT INTO public.camisetas_grupo (grupo_id, equipo_id, nombre, color, camiseta, orden)
    VALUES
      (g.id, e1, coalesce(nullif(btrim(n1), ''), 'Equipo 1'), coalesce(c1, '#6b7280'), p1, 1),
      (g.id, e2, coalesce(nullif(btrim(n2), ''), 'Equipo 2'), coalesce(c2, '#6b7280'), p2, 2);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- RLS: miembros leen, admin escribe. anon no entra.
-- ---------------------------------------------------------------------------
ALTER TABLE public.camisetas_grupo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enlaces_unirse ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.camisetas_grupo FROM PUBLIC;
REVOKE ALL ON TABLE public.camisetas_grupo FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.camisetas_grupo TO authenticated;
GRANT ALL ON TABLE public.camisetas_grupo TO service_role;

REVOKE ALL ON TABLE public.enlaces_unirse FROM PUBLIC;
REVOKE ALL ON TABLE public.enlaces_unirse FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.enlaces_unirse TO authenticated;
GRANT ALL ON TABLE public.enlaces_unirse TO service_role;

DROP POLICY IF EXISTS "Miembro lee camisetas del grupo" ON public.camisetas_grupo;
CREATE POLICY "Miembro lee camisetas del grupo" ON public.camisetas_grupo
  FOR SELECT TO authenticated
  USING (public.es_miembro_grupo(grupo_id));

DROP POLICY IF EXISTS "Admin grupo escribe camisetas" ON public.camisetas_grupo;
CREATE POLICY "Admin grupo escribe camisetas" ON public.camisetas_grupo
  FOR ALL TO authenticated
  USING (public.es_admin_grupo(grupo_id))
  WITH CHECK (public.es_admin_grupo(grupo_id));

DROP POLICY IF EXISTS "Admin grupo gestiona enlace unirse" ON public.enlaces_unirse;
CREATE POLICY "Admin grupo gestiona enlace unirse" ON public.enlaces_unirse
  FOR ALL TO authenticated
  USING (public.es_admin_grupo(grupo_id))
  WITH CHECK (public.es_admin_grupo(grupo_id));

-- Un autenticado puede crear su ficha si todavía no tiene.
DROP POLICY IF EXISTS "Crea su propia ficha" ON public.jugadores;
CREATE POLICY "Crea su propia ficha" ON public.jugadores
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

-- ---------------------------------------------------------------------------
-- Un grupo no puede quedarse sin ningún admin activo
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.impedir_grupo_sin_admin()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_grupo bigint;
  v_admins integer;
BEGIN
  v_grupo := coalesce(NEW.grupo_id, OLD.grupo_id);
  SELECT count(*)::integer INTO v_admins
  FROM public.grupo_miembros
  WHERE grupo_id = v_grupo
    AND activo
    AND rol = 'admin';

  IF TG_OP = 'DELETE' AND OLD.rol = 'admin' AND OLD.activo AND v_admins < 1 THEN
    RAISE EXCEPTION 'el grupo necesita al menos un administrador' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF (OLD.rol = 'admin' AND OLD.activo)
       AND (NEW.rol IS DISTINCT FROM 'admin' OR NEW.activo IS DISTINCT FROM true)
       AND v_admins < 1 THEN
      RAISE EXCEPTION 'el grupo necesita al menos un administrador' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN coalesce(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS impedir_grupo_sin_admin ON public.grupo_miembros;
CREATE CONSTRAINT TRIGGER impedir_grupo_sin_admin
  AFTER UPDATE OR DELETE ON public.grupo_miembros
  DEFERRABLE INITIALLY IMMEDIATE
  FOR EACH ROW
  EXECUTE FUNCTION public.impedir_grupo_sin_admin();

-- Mínimo dos camisetas por grupo al borrar.
CREATE OR REPLACE FUNCTION public.impedir_menos_de_dos_camisetas()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF (SELECT count(*) FROM public.camisetas_grupo WHERE grupo_id = OLD.grupo_id) < 2 THEN
    RAISE EXCEPTION 'el grupo necesita al menos dos camisetas' USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS impedir_menos_de_dos_camisetas ON public.camisetas_grupo;
CREATE CONSTRAINT TRIGGER impedir_menos_de_dos_camisetas
  AFTER DELETE ON public.camisetas_grupo
  DEFERRABLE INITIALLY IMMEDIATE
  FOR EACH ROW
  EXECUTE FUNCTION public.impedir_menos_de_dos_camisetas();

-- ---------------------------------------------------------------------------
-- Ficha propia (registro abierto)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.asegurar_ficha_propia(
  p_nombre text,
  p_posicion text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id integer;
  v_nombre text;
  v_dorsal integer;
  v_posicion text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'sin_sesion');
  END IF;

  v_nombre := left(btrim(coalesce(p_nombre, '')), 255);
  IF v_nombre = '' THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'nombre_vacio');
  END IF;

  v_posicion := nullif(btrim(coalesce(p_posicion, '')), '');
  IF v_posicion IS NOT NULL AND v_posicion NOT IN ('defensa', 'mediocampista', 'delantero') THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'posicion_invalida');
  END IF;

  SELECT id INTO v_id FROM public.jugadores WHERE user_id = v_uid LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.jugadores
    SET nombre = v_nombre,
        posicion_principal = coalesce(v_posicion, posicion_principal)
    WHERE id = v_id;
    RETURN jsonb_build_object('ok', true, 'jugador_id', v_id, 'creada', false);
  END IF;

  SELECT coalesce(max(dorsal), 0) + 1 INTO v_dorsal FROM public.jugadores;

  PERFORM set_config('app.trusted_account_link', 'on', true);
  INSERT INTO public.jugadores (nombre, dorsal, user_id, posicion_principal)
  VALUES (v_nombre, v_dorsal, v_uid, v_posicion)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'jugador_id', v_id, 'creada', true);
END;
$$;

-- ---------------------------------------------------------------------------
-- Vista mínima de /unirme/[token] (anon permitido)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.vista_unirme(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_hash text;
  v_grupo public.grupos%ROWTYPE;
BEGIN
  IF p_token IS NULL OR length(p_token) < 43 OR length(p_token) > 128 THEN
    RETURN jsonb_build_object('estado', 'invalida');
  END IF;

  v_hash := encode(digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');

  SELECT g.* INTO v_grupo
  FROM public.enlaces_unirse e
  JOIN public.grupos g ON g.id = e.grupo_id
  WHERE e.token_hash = v_hash;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('estado', 'invalida');
  END IF;

  IF v_grupo.archivado_at IS NOT NULL THEN
    RETURN jsonb_build_object('estado', 'archivado');
  END IF;

  RETURN jsonb_build_object(
    'estado', 'valida',
    'nombre', v_grupo.nombre,
    'escudo_url', v_grupo.escudo_url,
    'dia_semana', v_grupo.dia_semana,
    'hora_habitual', v_grupo.hora_habitual
  );
END;
$$;

-- Une al usuario autenticado al grupo del enlace. Reutilizable.
CREATE OR REPLACE FUNCTION public.unirse_con_enlace(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_hash text;
  v_grupo public.grupos%ROWTYPE;
  v_jugador integer;
  v_dorsal integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'sin_sesion');
  END IF;

  IF p_token IS NULL OR length(p_token) < 43 OR length(p_token) > 128 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'invalida');
  END IF;

  SELECT id, dorsal INTO v_jugador, v_dorsal
  FROM public.jugadores
  WHERE user_id = v_uid
  LIMIT 1;

  IF v_jugador IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'sin_ficha');
  END IF;

  v_hash := encode(digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');

  SELECT g.* INTO v_grupo
  FROM public.enlaces_unirse e
  JOIN public.grupos g ON g.id = e.grupo_id
  WHERE e.token_hash = v_hash;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'invalida');
  END IF;

  IF v_grupo.archivado_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'archivado');
  END IF;

  INSERT INTO public.grupo_miembros (grupo_id, jugador_id, rol, dorsal, activo)
  VALUES (v_grupo.id, v_jugador, 'jugador', v_dorsal, true)
  ON CONFLICT (grupo_id, jugador_id) DO UPDATE
    SET activo = true;

  RETURN jsonb_build_object('ok', true, 'slug', v_grupo.slug, 'grupo_id', v_grupo.id);
END;
$$;

-- ---------------------------------------------------------------------------
-- Crear grupo: temporada, camisetas, admin y enlace
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crear_grupo_completo(
  p_nombre text,
  p_slug text,
  p_escudo_url text,
  p_dia_semana text,
  p_hora_habitual time,
  p_cupo_titulares integer,
  p_camiseta1_nombre text,
  p_camiseta1_color text,
  p_camiseta2_nombre text,
  p_camiseta2_color text,
  p_token_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_jugador integer;
  v_dorsal integer;
  v_grupo bigint;
  v_slug text;
  v_n integer := 0;
  v_eq1 integer;
  v_eq2 integer;
  v_inicio date;
  v_fin date;
  v_temp bigint;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'sin_sesion');
  END IF;

  SELECT id, dorsal INTO v_jugador, v_dorsal
  FROM public.jugadores
  WHERE user_id = v_uid
  LIMIT 1;
  IF v_jugador IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'sin_ficha');
  END IF;

  IF length(btrim(coalesce(p_nombre, ''))) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'nombre_vacio');
  END IF;
  IF p_slug IS NULL OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR length(p_slug) < 2 OR length(p_slug) > 64 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'slug_invalido');
  END IF;
  IF p_cupo_titulares IS NULL OR p_cupo_titulares < 4 OR p_cupo_titulares > 22 OR p_cupo_titulares % 2 <> 0 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'cupo_invalido');
  END IF;
  IF p_camiseta1_color IS NULL OR p_camiseta1_color !~ '^#[0-9A-Fa-f]{6}$'
     OR p_camiseta2_color IS NULL OR p_camiseta2_color !~ '^#[0-9A-Fa-f]{6}$' THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'color_invalido');
  END IF;
  IF length(btrim(coalesce(p_camiseta1_nombre, ''))) = 0
     OR length(btrim(coalesce(p_camiseta2_nombre, ''))) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'camiseta_invalida');
  END IF;
  IF p_token_hash IS NULL OR length(p_token_hash) <> 64 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'token_invalido');
  END IF;

  v_slug := p_slug;
  WHILE EXISTS (SELECT 1 FROM public.grupos WHERE slug = v_slug) LOOP
    v_n := v_n + 1;
    v_slug := left(p_slug, 60) || '-' || v_n::text;
  END LOOP;

  INSERT INTO public.grupos (
    slug, nombre, escudo_url, dia_semana, hora_habitual, cupo_titulares,
    puntos_victoria, puntos_empate, puntos_derrota, creado_por
  ) VALUES (
    v_slug,
    btrim(p_nombre),
    nullif(btrim(coalesce(p_escudo_url, '')), ''),
    nullif(btrim(coalesce(p_dia_semana, '')), ''),
    p_hora_habitual,
    p_cupo_titulares,
    3, 1, 0,
    v_uid
  )
  RETURNING id INTO v_grupo;

  v_inicio := date_trunc('year', (timezone('Europe/Madrid', now()))::date)::date;
  v_fin := (v_inicio + interval '1 year' - interval '1 day')::date;

  INSERT INTO public.temporadas (nombre, fecha_inicio, fecha_fin, grupo_id)
  VALUES (
    'Temporada ' || to_char(v_inicio, 'YYYY'),
    v_inicio,
    v_fin,
    v_grupo
  )
  RETURNING id INTO v_temp;

  INSERT INTO public.equipos (nombre, color, camiseta)
  VALUES (btrim(p_camiseta1_nombre) || ' · ' || v_slug, lower(p_camiseta1_color), NULL)
  RETURNING id INTO v_eq1;
  INSERT INTO public.equipos (nombre, color, camiseta)
  VALUES (btrim(p_camiseta2_nombre) || ' · ' || v_slug, lower(p_camiseta2_color), NULL)
  RETURNING id INTO v_eq2;

  INSERT INTO public.camisetas_grupo (grupo_id, equipo_id, nombre, color, orden)
  VALUES
    (v_grupo, v_eq1, btrim(p_camiseta1_nombre), lower(p_camiseta1_color), 1),
    (v_grupo, v_eq2, btrim(p_camiseta2_nombre), lower(p_camiseta2_color), 2);

  INSERT INTO public.grupo_miembros (grupo_id, jugador_id, rol, dorsal, activo)
  VALUES (v_grupo, v_jugador, 'admin', v_dorsal, true);

  INSERT INTO public.enlaces_unirse (grupo_id, token_hash, created_by)
  VALUES (v_grupo, p_token_hash, v_uid);

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_grupo,
    'slug', v_slug,
    'temporada_id', v_temp
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- Recalcular puntos de la temporada activa
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recalcular_puntos_temporada_activa(p_grupo_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_temp integer;
  v_victoria integer;
  v_empate integer;
  v_derrota integer;
  v_hoy date;
  v_partidos integer := 0;
  p record;
BEGIN
  IF auth.uid() IS NULL OR NOT public.es_admin_grupo(p_grupo_id) THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'sin_permiso');
  END IF;

  SELECT puntos_victoria, puntos_empate, puntos_derrota
    INTO v_victoria, v_empate, v_derrota
  FROM public.grupos
  WHERE id = p_grupo_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'grupo_no_encontrado');
  END IF;

  v_hoy := (timezone('Europe/Madrid', now()))::date;
  SELECT t.id INTO v_temp
  FROM public.temporadas t
  WHERE t.grupo_id = p_grupo_id
    AND t.fecha_inicio <= v_hoy
    AND t.fecha_fin >= v_hoy
  ORDER BY t.fecha_inicio DESC
  LIMIT 1;

  IF v_temp IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'sin_temporada');
  END IF;

  FOR p IN
    SELECT id, equipo1_id, equipo2_id, equipo1_goles, equipo2_goles
    FROM public.partidos
    WHERE grupo_id = p_grupo_id
      AND temporada_id = v_temp
      AND equipo1_goles IS NOT NULL
      AND equipo2_goles IS NOT NULL
  LOOP
    IF p.equipo1_goles = p.equipo2_goles THEN
      UPDATE public.alineaciones
      SET puntos = v_empate
      WHERE partido_id = p.id
        AND equipo_id IS NOT NULL;
    ELSIF p.equipo1_goles > p.equipo2_goles THEN
      UPDATE public.alineaciones SET puntos = v_victoria
      WHERE partido_id = p.id AND equipo_id = p.equipo1_id;
      UPDATE public.alineaciones SET puntos = v_derrota
      WHERE partido_id = p.id AND equipo_id = p.equipo2_id;
    ELSE
      UPDATE public.alineaciones SET puntos = v_victoria
      WHERE partido_id = p.id AND equipo_id = p.equipo2_id;
      UPDATE public.alineaciones SET puntos = v_derrota
      WHERE partido_id = p.id AND equipo_id = p.equipo1_id;
    END IF;
    v_partidos := v_partidos + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'temporada_id', v_temp, 'partidos', v_partidos);
END;
$$;

-- Guarda el sistema de puntos y recalcula la temporada activa en la misma transacción.
CREATE OR REPLACE FUNCTION public.guardar_sistema_puntos(
  p_grupo_id bigint,
  p_victoria integer,
  p_empate integer,
  p_derrota integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recalc jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.es_admin_grupo(p_grupo_id) THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'sin_permiso');
  END IF;
  IF p_victoria IS NULL OR p_empate IS NULL OR p_derrota IS NULL
     OR p_victoria < 0 OR p_empate < 0 OR p_derrota < 0
     OR p_victoria > 20 OR p_empate > 20 OR p_derrota > 20 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'puntos_invalidos');
  END IF;

  UPDATE public.grupos
  SET puntos_victoria = p_victoria,
      puntos_empate = p_empate,
      puntos_derrota = p_derrota
  WHERE id = p_grupo_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'grupo_no_encontrado');
  END IF;

  v_recalc := public.recalcular_puntos_temporada_activa(p_grupo_id);
  IF coalesce((v_recalc ->> 'ok')::boolean, false) THEN
    RETURN v_recalc;
  END IF;
  IF v_recalc ->> 'codigo' = 'sin_temporada' THEN
    RETURN jsonb_build_object('ok', true, 'partidos', 0);
  END IF;
  RAISE EXCEPTION 'no se pudo recalcular la clasificación' USING ERRCODE = 'P0001';
END;
$$;

-- Al consumir una invitación clásica, entra también al grupo.
CREATE OR REPLACE FUNCTION public.consumir_invitacion(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_hash text;
  v_inv public.invitaciones%ROWTYPE;
  v_jugador_id integer;
  v_nombre text;
  v_dorsal integer;
  v_user_id uuid;
  v_meta jsonb;
  v_nuevo_nombre text;
  v_nuevo_dorsal integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT id, nombre INTO v_jugador_id, v_nombre
  FROM public.jugadores
  WHERE user_id = v_uid
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'codigo', 'ya_vinculado',
      'nombre', v_nombre,
      'jugador_id', v_jugador_id
    );
  END IF;

  IF p_token IS NULL OR length(p_token) < 43 OR length(p_token) > 128 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'invalida');
  END IF;

  v_hash := encode(digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');

  SELECT * INTO v_inv
  FROM public.invitaciones
  WHERE token_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'invalida');
  END IF;

  IF v_inv.used_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'usada');
  END IF;

  IF v_inv.expires_at <= now() THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'caducada');
  END IF;

  PERFORM set_config('app.trusted_account_link', 'on', true);

  IF v_inv.jugador_id IS NOT NULL THEN
    SELECT id, nombre, dorsal, user_id
    INTO v_jugador_id, v_nombre, v_dorsal, v_user_id
    FROM public.jugadores
    WHERE id = v_inv.jugador_id
    FOR UPDATE;

    IF NOT FOUND OR (v_user_id IS NOT NULL AND v_user_id IS DISTINCT FROM v_uid) THEN
      RETURN jsonb_build_object(
        'ok', false,
        'codigo', 'jugador_ya_vinculado',
        'nombre', v_nombre
      );
    END IF;

    UPDATE public.jugadores
    SET user_id = v_uid
    WHERE id = v_jugador_id
      AND user_id IS NULL;

    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'ok', false,
        'codigo', 'jugador_ya_vinculado',
        'nombre', v_nombre
      );
    END IF;
  ELSE
    v_meta := coalesce(auth.jwt() -> 'user_metadata', '{}'::jsonb);
    v_nuevo_nombre := left(btrim(coalesce(
      nullif(btrim(v_meta ->> 'full_name'), ''),
      nullif(btrim(v_meta ->> 'name'), ''),
      nullif(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1), ''),
      'Jugador'
    )), 255);

    SELECT coalesce(max(dorsal), 0) + 1 INTO v_nuevo_dorsal
    FROM public.jugadores;

    INSERT INTO public.jugadores (nombre, dorsal, user_id)
    VALUES (v_nuevo_nombre, v_nuevo_dorsal, v_uid)
    RETURNING id, nombre, dorsal INTO v_jugador_id, v_nombre, v_dorsal;
  END IF;

  IF v_inv.grupo_id IS NOT NULL THEN
    INSERT INTO public.grupo_miembros (grupo_id, jugador_id, rol, dorsal, activo)
    VALUES (v_inv.grupo_id, v_jugador_id, 'jugador', v_dorsal, true)
    ON CONFLICT (grupo_id, jugador_id) DO UPDATE
      SET activo = true;
  END IF;

  UPDATE public.invitaciones
  SET used_at = now(),
      used_by_user_id = v_uid
  WHERE id = v_inv.id
    AND used_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invitacion en uso' USING ERRCODE = '40001';
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'codigo', CASE WHEN v_inv.jugador_id IS NULL THEN 'generica' ELSE 'personalizada' END,
    'jugador_id', v_jugador_id,
    'nombre', v_nombre,
    'dorsal', v_dorsal
  );
END;
$$;

REVOKE ALL ON FUNCTION public.asegurar_ficha_propia(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vista_unirme(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.unirse_con_enlace(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.crear_grupo_completo(text, text, text, text, time, integer, text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.recalcular_puntos_temporada_activa(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guardar_sistema_puntos(bigint, integer, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.impedir_grupo_sin_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.impedir_menos_de_dos_camisetas() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.asegurar_ficha_propia(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vista_unirme(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.unirse_con_enlace(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crear_grupo_completo(text, text, text, text, time, integer, text, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.recalcular_puntos_temporada_activa(bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guardar_sistema_puntos(bigint, integer, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.consumir_invitacion(text) TO authenticated, service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

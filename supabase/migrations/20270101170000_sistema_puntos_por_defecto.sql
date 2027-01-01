-- Nuevos grupos: victoria 3, empate 2, derrota 1.
-- No reescribe los puntos de grupos que ya existen (siguen con su marcador).
-- Timestamp posterior a 20261231235545.

ALTER TABLE public.grupos
  ALTER COLUMN puntos_victoria SET DEFAULT 3,
  ALTER COLUMN puntos_empate SET DEFAULT 2,
  ALTER COLUMN puntos_derrota SET DEFAULT 1;

ALTER TABLE public.grupos
  ADD COLUMN IF NOT EXISTS puntos_aviso_at timestamptz;

COMMENT ON COLUMN public.grupos.puntos_aviso_at IS
  'Marca el último cambio del sistema de puntos desde configuración. NULL en grupos nuevos.';

DROP FUNCTION IF EXISTS public.crear_grupo_completo(
  text, text, text, text, time, integer, text, text, text, text, text, text
);

CREATE FUNCTION public.crear_grupo_completo(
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
  p_token_hash text,
  p_token text,
  p_puntos_victoria integer DEFAULT 3,
  p_puntos_empate integer DEFAULT 2,
  p_puntos_derrota integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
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
  v_hoy date;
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
  IF p_token IS NULL OR p_token !~ '^[A-Za-z0-9_-]{43,128}$' THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'token_invalido');
  END IF;
  IF encode(digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex') IS DISTINCT FROM p_token_hash THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'token_invalido');
  END IF;
  IF p_puntos_victoria IS NULL OR p_puntos_empate IS NULL OR p_puntos_derrota IS NULL
     OR p_puntos_victoria < 0 OR p_puntos_empate < 0 OR p_puntos_derrota < 0
     OR p_puntos_victoria > 20 OR p_puntos_empate > 20 OR p_puntos_derrota > 20 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'puntos_invalidos');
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
    p_puntos_victoria, p_puntos_empate, p_puntos_derrota,
    v_uid
  )
  RETURNING id INTO v_grupo;

  v_hoy := (timezone('Europe/Madrid', now()))::date;

  INSERT INTO public.temporadas (nombre, fecha_inicio, fecha_fin, grupo_id)
  VALUES (
    'Temporada ' || to_char(v_hoy, 'YY') || '/' || to_char((v_hoy + interval '1 year')::date, 'YY'),
    v_hoy,
    NULL,
    v_grupo
  )
  RETURNING id INTO v_temp;

  INSERT INTO public.equipos (nombre, color, camiseta)
  VALUES (btrim(p_camiseta1_nombre), lower(p_camiseta1_color), NULL)
  RETURNING id INTO v_eq1;
  INSERT INTO public.equipos (nombre, color, camiseta)
  VALUES (btrim(p_camiseta2_nombre), lower(p_camiseta2_color), NULL)
  RETURNING id INTO v_eq2;

  INSERT INTO public.camisetas_grupo (grupo_id, equipo_id, nombre, color, orden)
  VALUES
    (v_grupo, v_eq1, btrim(p_camiseta1_nombre), lower(p_camiseta1_color), 1),
    (v_grupo, v_eq2, btrim(p_camiseta2_nombre), lower(p_camiseta2_color), 2);

  INSERT INTO public.grupo_miembros (grupo_id, jugador_id, rol, dorsal, activo)
  VALUES (v_grupo, v_jugador, 'admin', v_dorsal, true);

  INSERT INTO public.enlaces_unirse (grupo_id, token_hash, token, activo, created_by)
  VALUES (v_grupo, p_token_hash, p_token, true, v_uid);

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_grupo,
    'slug', v_slug,
    'temporada_id', v_temp
  );
END;
$$;

REVOKE ALL ON FUNCTION public.crear_grupo_completo(
  text, text, text, text, time, integer, text, text, text, text, text, text, integer, integer, integer
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_grupo_completo(
  text, text, text, text, time, integer, text, text, text, text, text, text, integer, integer, integer
) TO authenticated, service_role;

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
      puntos_derrota = p_derrota,
      puntos_aviso_at = now()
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

REVOKE ALL ON FUNCTION public.guardar_sistema_puntos(bigint, integer, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_sistema_puntos(bigint, integer, integer, integer) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

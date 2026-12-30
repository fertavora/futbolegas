-- Temporada activa = fecha_fin IS NULL. Cerrar escribe fecha_fin = hoy
-- y deja de parecer vigente el mismo día. Como máximo una abierta por grupo.

ALTER TABLE public.temporadas ALTER COLUMN fecha_fin DROP NOT NULL;

DO $$
DECLARE
  v_hoy date := (timezone('Europe/Madrid', now()))::date;
BEGIN
  -- Si un grupo tiene varias temporadas que hoy cubrían el rango, queda
  -- abierta solo la de inicio más reciente.
  WITH candidatas AS (
    SELECT
      t.id,
      row_number() OVER (
        PARTITION BY t.grupo_id
        ORDER BY t.fecha_inicio DESC, t.id DESC
      ) AS n
    FROM public.temporadas t
    WHERE t.fecha_inicio <= v_hoy
      AND t.fecha_fin >= v_hoy
  )
  UPDATE public.temporadas t
  SET fecha_fin = CASE WHEN c.n = 1 THEN NULL ELSE v_hoy END
  FROM candidatas c
  WHERE t.id = c.id;
END $$;

ALTER TABLE public.temporadas
  DROP CONSTRAINT IF EXISTS temporadas_fecha_fin_despues_inicio;

ALTER TABLE public.temporadas
  ADD CONSTRAINT temporadas_fecha_fin_despues_inicio
  CHECK (fecha_fin IS NULL OR fecha_fin >= fecha_inicio);

CREATE UNIQUE INDEX IF NOT EXISTS temporadas_una_activa_por_grupo
  ON public.temporadas (grupo_id)
  WHERE fecha_fin IS NULL;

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

  SELECT t.id INTO v_temp
  FROM public.temporadas t
  WHERE t.grupo_id = p_grupo_id
    AND t.fecha_fin IS NULL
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
      WHERE t.fecha_fin IS NOT NULL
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
    WHERE t.fecha_fin IS NOT NULL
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
  p_token_hash text,
  p_token text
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

REVOKE ALL ON FUNCTION public.crear_grupo_completo(text, text, text, text, time, integer, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crear_grupo_completo(text, text, text, text, time, integer, text, text, text, text, text, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

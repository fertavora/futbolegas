-- Enlace del grupo recuperable por admins, revocable y sin caducidad.
-- Las invitaciones personales siguen en invitaciones y se abren en /unirme.
-- Timestamp posterior a 20261223120000.
-- Local y CI aplican este archivo con `supabase db reset` o `migration up`.
-- No enlaza ni empuja a un proyecto remoto. No borra filas de liga.

ALTER TABLE public.enlaces_unirse
  ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS token text,
  ADD COLUMN IF NOT EXISTS activo boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS revocado_at timestamptz;

UPDATE public.enlaces_unirse
SET id = gen_random_uuid()
WHERE id IS NULL;

ALTER TABLE public.enlaces_unirse
  ALTER COLUMN id SET NOT NULL;

ALTER TABLE public.enlaces_unirse
  DROP CONSTRAINT IF EXISTS enlaces_unirse_pkey;

ALTER TABLE public.enlaces_unirse
  ADD CONSTRAINT enlaces_unirse_pkey PRIMARY KEY (id);

CREATE UNIQUE INDEX IF NOT EXISTS enlaces_unirse_grupo_activo
  ON public.enlaces_unirse (grupo_id)
  WHERE activo;

CREATE INDEX IF NOT EXISTS idx_enlaces_unirse_grupo
  ON public.enlaces_unirse (grupo_id);

ALTER TABLE public.enlaces_unirse
  DROP CONSTRAINT IF EXISTS enlaces_unirse_token_formato;

ALTER TABLE public.enlaces_unirse
  ADD CONSTRAINT enlaces_unirse_token_formato CHECK (
    token IS NULL OR token ~ '^[A-Za-z0-9_-]{43,128}$'
  );

-- El token en claro solo lo lee el admin del grupo (la política ya existente).
-- anon no tiene GRANT sobre la tabla.

CREATE OR REPLACE FUNCTION public.vista_unirme(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_hash text;
  v_enlace public.enlaces_unirse%ROWTYPE;
  v_inv public.invitaciones%ROWTYPE;
  v_grupo public.grupos%ROWTYPE;
  v_jugador public.jugadores%ROWTYPE;
BEGIN
  IF p_token IS NULL OR length(p_token) < 43 OR length(p_token) > 128 THEN
    RETURN jsonb_build_object('estado', 'invalida');
  END IF;

  v_hash := encode(digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');

  SELECT * INTO v_enlace
  FROM public.enlaces_unirse
  WHERE token_hash = v_hash;

  IF FOUND THEN
    IF NOT v_enlace.activo THEN
      RETURN jsonb_build_object('estado', 'revocada');
    END IF;

    SELECT * INTO v_grupo FROM public.grupos WHERE id = v_enlace.grupo_id;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('estado', 'invalida');
    END IF;
    IF v_grupo.archivado_at IS NOT NULL THEN
      RETURN jsonb_build_object('estado', 'archivado');
    END IF;

    RETURN jsonb_build_object(
      'estado', 'valida',
      'tipo', 'grupo',
      'grupo_id', v_grupo.id,
      'slug', v_grupo.slug,
      'nombre', v_grupo.nombre,
      'escudo_url', v_grupo.escudo_url,
      'dia_semana', v_grupo.dia_semana,
      'hora_habitual', v_grupo.hora_habitual
    );
  END IF;

  SELECT * INTO v_inv
  FROM public.invitaciones
  WHERE token_hash = v_hash;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('estado', 'invalida');
  END IF;

  IF v_inv.used_at IS NOT NULL THEN
    RETURN jsonb_build_object('estado', 'usada');
  END IF;

  IF v_inv.expires_at <= now() THEN
    RETURN jsonb_build_object('estado', 'caducada');
  END IF;

  SELECT * INTO v_grupo FROM public.grupos WHERE id = v_inv.grupo_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('estado', 'invalida');
  END IF;
  IF v_grupo.archivado_at IS NOT NULL THEN
    RETURN jsonb_build_object('estado', 'archivado');
  END IF;

  IF v_inv.jugador_id IS NULL THEN
    RETURN jsonb_build_object(
      'estado', 'valida',
      'tipo', 'generica',
      'grupo_id', v_grupo.id,
      'slug', v_grupo.slug,
      'nombre', v_grupo.nombre,
      'escudo_url', v_grupo.escudo_url,
      'dia_semana', v_grupo.dia_semana,
      'hora_habitual', v_grupo.hora_habitual
    );
  END IF;

  SELECT * INTO v_jugador FROM public.jugadores WHERE id = v_inv.jugador_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('estado', 'invalida');
  END IF;

  RETURN jsonb_build_object(
    'estado', 'valida',
    'tipo', 'personal',
    'grupo_id', v_grupo.id,
    'slug', v_grupo.slug,
    'nombre', v_grupo.nombre,
    'escudo_url', v_grupo.escudo_url,
    'dia_semana', v_grupo.dia_semana,
    'hora_habitual', v_grupo.hora_habitual,
    'jugador_nombre', v_jugador.nombre,
    'jugador_dorsal', v_jugador.dorsal,
    'jugador_id', v_jugador.id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.unirse_con_enlace(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_hash text;
  v_enlace public.enlaces_unirse%ROWTYPE;
  v_grupo public.grupos%ROWTYPE;
  v_jugador integer;
  v_dorsal integer;
  v_ya boolean := false;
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

  SELECT * INTO v_enlace
  FROM public.enlaces_unirse
  WHERE token_hash = v_hash;

  IF NOT FOUND OR NOT v_enlace.activo THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'invalida');
  END IF;

  SELECT * INTO v_grupo FROM public.grupos WHERE id = v_enlace.grupo_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'invalida');
  END IF;

  IF v_grupo.archivado_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'archivado');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.grupo_miembros
    WHERE grupo_id = v_grupo.id AND jugador_id = v_jugador AND activo
  ) INTO v_ya;

  IF NOT v_ya THEN
    INSERT INTO public.grupo_miembros (grupo_id, jugador_id, rol, dorsal, activo)
    VALUES (v_grupo.id, v_jugador, 'jugador', v_dorsal, true)
    ON CONFLICT (grupo_id, jugador_id) DO UPDATE
      SET activo = true;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'slug', v_grupo.slug,
    'grupo_id', v_grupo.id,
    'ya_miembro', v_ya
  );
END;
$$;

-- Acepta una invitación personal o genérica antigua desde /unirme.
CREATE OR REPLACE FUNCTION public.aceptar_invitacion_unirme(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_hash text;
  v_inv public.invitaciones%ROWTYPE;
  v_grupo public.grupos%ROWTYPE;
  v_jugador_id integer;
  v_nombre text;
  v_dorsal integer;
  v_user_id uuid;
  v_propia integer;
  v_propia_dorsal integer;
  v_ya boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'sin_sesion');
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

  SELECT * INTO v_grupo FROM public.grupos WHERE id = v_inv.grupo_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'invalida');
  END IF;
  IF v_grupo.archivado_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'archivado');
  END IF;

  SELECT id, dorsal INTO v_propia, v_propia_dorsal
  FROM public.jugadores
  WHERE user_id = v_uid
  LIMIT 1;

  IF v_propia IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.grupo_miembros
      WHERE grupo_id = v_grupo.id AND jugador_id = v_propia AND activo
    ) INTO v_ya;
    IF v_ya THEN
      RETURN jsonb_build_object(
        'ok', true,
        'codigo', 'ya_miembro',
        'slug', v_grupo.slug,
        'grupo_id', v_grupo.id,
        'ya_miembro', true
      );
    END IF;
  END IF;

  PERFORM set_config('app.trusted_account_link', 'on', true);

  IF v_inv.jugador_id IS NOT NULL THEN
    SELECT id, nombre, dorsal, user_id
    INTO v_jugador_id, v_nombre, v_dorsal, v_user_id
    FROM public.jugadores
    WHERE id = v_inv.jugador_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'codigo', 'invalida');
    END IF;

    IF v_propia IS NULL THEN
      IF v_user_id IS NOT NULL AND v_user_id IS DISTINCT FROM v_uid THEN
        RETURN jsonb_build_object('ok', false, 'codigo', 'jugador_ya_vinculado', 'nombre', v_nombre);
      END IF;
      UPDATE public.jugadores
      SET user_id = v_uid
      WHERE id = v_jugador_id
        AND (user_id IS NULL OR user_id = v_uid);
      IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'codigo', 'jugador_ya_vinculado', 'nombre', v_nombre);
      END IF;
    ELSE
      -- La cuenta ya tiene ficha: entra al grupo con esa ficha.
      v_jugador_id := v_propia;
      v_dorsal := v_propia_dorsal;
      IF v_inv.jugador_id IS DISTINCT FROM v_propia THEN
        UPDATE public.grupo_miembros
        SET activo = false
        WHERE grupo_id = v_grupo.id
          AND jugador_id = v_inv.jugador_id
          AND EXISTS (
            SELECT 1 FROM public.jugadores j
            WHERE j.id = v_inv.jugador_id AND j.user_id IS NULL
          );
      END IF;
    END IF;
  ELSE
    IF v_propia IS NULL THEN
      PERFORM set_config('app.trusted_account_link', 'on', true);
      INSERT INTO public.jugadores (nombre, dorsal, user_id)
      VALUES (
        left(btrim(coalesce(
          nullif(btrim(auth.jwt() -> 'user_metadata' ->> 'full_name'), ''),
          nullif(btrim(auth.jwt() -> 'user_metadata' ->> 'name'), ''),
          nullif(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1), ''),
          'Jugador'
        )), 255),
        (SELECT coalesce(max(dorsal), 0) + 1 FROM public.jugadores),
        v_uid
      )
      RETURNING id, dorsal INTO v_jugador_id, v_dorsal;
    ELSE
      v_jugador_id := v_propia;
      v_dorsal := v_propia_dorsal;
    END IF;
  END IF;

  INSERT INTO public.grupo_miembros (grupo_id, jugador_id, rol, dorsal, activo)
  VALUES (v_grupo.id, v_jugador_id, 'jugador', v_dorsal, true)
  ON CONFLICT (grupo_id, jugador_id) DO UPDATE
    SET activo = true;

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
    'slug', v_grupo.slug,
    'grupo_id', v_grupo.id,
    'jugador_id', v_jugador_id
  );
END;
$$;

DROP FUNCTION IF EXISTS public.crear_grupo_completo(text, text, text, text, time, integer, text, text, text, text, text);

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

REVOKE ALL ON FUNCTION public.vista_unirme(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.unirse_con_enlace(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.aceptar_invitacion_unirme(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.crear_grupo_completo(text, text, text, text, time, integer, text, text, text, text, text, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.vista_unirme(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.unirse_con_enlace(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.aceptar_invitacion_unirme(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crear_grupo_completo(text, text, text, text, time, integer, text, text, text, text, text, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
